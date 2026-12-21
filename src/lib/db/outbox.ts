import type { TransactionInput } from '#/types/api/transaction'

import { getDb } from './database'
import type {
  OutboxEntity,
  OutboxOperation,
  OutboxPayload,
  OutboxResultStatus,
  OutboxStatus,
} from './schema'

export type EnqueueInput = {
  entity: OutboxEntity
  id: string
  baseVersion: number | null
} & OutboxPayload

export type OutboxResult = {
  clientId: string
  status: OutboxResultStatus
  error?: string | null
}

// `createdAt` dibuat naik ketat agar urutan kirim = urutan antre, termasuk
// operasi pada milidetik yang sama atau jam perangkat yang mundur.
function nextCreatedAt(last: string | undefined) {
  const now = Date.now()
  const floor = last === undefined ? now : Date.parse(last) + 1

  return new Date(Math.max(now, floor)).toISOString()
}

export async function enqueue(input: EnqueueInput): Promise<OutboxOperation> {
  const db = await getDb()
  const tx = db.transaction('outbox', 'readwrite')
  const last = await tx.store.index('createdAt').openCursor(null, 'prev')
  const operation: OutboxOperation = {
    ...input,
    clientId: crypto.randomUUID(),
    status: 'pending',
    attempts: 0,
    lastError: null,
    createdAt: nextCreatedAt(last?.value.createdAt),
  }

  await Promise.all([tx.store.add(operation), tx.done])

  return operation
}

// Operasi berstatus `pending`, terlama lebih dulu.
export async function listPending(limit?: number) {
  const db = await getDb()
  const operations = await db.getAllFromIndex('outbox', 'status', 'pending')

  // `createdAt` unik (lihat `nextCreatedAt`), jadi tidak ada seri.
  return operations
    .sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1))
    .slice(0, limit)
}

// Jumlah operasi yang belum dikonfirmasi server (`pending` + `sending`).
export async function countPending() {
  const db = await getDb()
  const tx = db.transaction('outbox')
  const index = tx.store.index('status')
  const [pending, sending] = await Promise.all([
    index.count('pending'),
    index.count('sending'),
    tx.done,
  ])

  return pending + sending
}

// Mengklaim operasi `pending` untuk dikirim: status → `sending`, attempts + 1.
// Hanya operasi yang masih `pending` yang dikembalikan.
export async function markSending(clientIds: readonly string[]) {
  const db = await getDb()
  const tx = db.transaction('outbox', 'readwrite')
  const claimed: OutboxOperation[] = []

  for (const clientId of clientIds) {
    const operation = await tx.store.get(clientId)

    if (operation?.status !== 'pending') continue

    const next: OutboxOperation = {
      ...operation,
      status: 'sending',
      attempts: operation.attempts + 1,
    }

    await tx.store.put(next)
    claimed.push(next)
  }

  await tx.done

  return claimed
}

// Menyimpan status balasan server per `clientId` (D-17).
export async function markResult(results: readonly OutboxResult[]) {
  const db = await getDb()
  const tx = db.transaction('outbox', 'readwrite')

  for (const { clientId, status, error = null } of results) {
    const operation = await tx.store.get(clientId)

    if (!operation) continue

    await tx.store.put({ ...operation, status, lastError: error })
  }

  await tx.done
}

// Push gagal tanpa balasan per operasi: kembalikan ke `pending` untuk dicoba
// lagi, dengan pesan error terakhir.
export async function markFailed(clientIds: readonly string[], error: string) {
  const db = await getDb()
  const tx = db.transaction('outbox', 'readwrite')

  for (const clientId of clientIds) {
    const operation = await tx.store.get(clientId)

    if (operation?.status !== 'sending') continue

    await tx.store.put({ ...operation, status: 'pending', lastError: error })
  }

  await tx.done
}

// Mengembalikan operasi `sending` yatim (tab tertutup saat push) ke `pending`.
// Aman karena runner memegang kunci sinkron saat memanggilnya; kalaupun
// terkirim ulang, server membalas `duplicate` berdasarkan `clientId`.
export async function requeueSending() {
  const db = await getDb()
  const tx = db.transaction('outbox', 'readwrite')
  const stale = await tx.store.index('status').getAll('sending')

  await Promise.all([
    ...stale.map((operation) =>
      tx.store.put({ ...operation, status: 'pending' }),
    ),
    tx.done,
  ])
}

// Operasi terbuka (`pending` atau `sending`), terlama lebih dulu. Dibaca dalam
// satu transaksi agar tidak ada operasi yang lolos saat berpindah status.
export async function listOpen() {
  const db = await getDb()
  const tx = db.transaction('outbox')
  const index = tx.store.index('status')
  const [pending, sending] = await Promise.all([
    index.getAll('pending'),
    index.getAll('sending'),
    tx.done,
  ])

  return [...pending, ...sending].sort((a, b) =>
    a.createdAt < b.createdAt ? -1 : 1,
  )
}

// Operasi terbuka terbaru untuk `id`, atau `undefined`. Operasi yang sudah
// dibalas (termasuk `conflict`/`rejected`) tidak dihitung.
export async function findOpenByEntityId(id: string) {
  const open = await listOpen()

  return open.filter((operation) => operation.id === id).at(-1)
}

// Mengganti `data` operasi yang masih `pending` (tipe operasi tetap). Mengembalikan
// operasi baru, atau `null` bila operasi sudah tidak `pending` (mis. sudah
// dikirim) atau berupa hapus; pemanggil lalu mengantre update baru.
export async function replacePendingData(
  clientId: string,
  data: TransactionInput,
) {
  const db = await getDb()
  const tx = db.transaction('outbox', 'readwrite')
  const operation = await tx.store.get(clientId)

  if (operation?.status !== 'pending' || operation.deleted) {
    await tx.done

    return null
  }

  const next: OutboxOperation = { ...operation, data }

  await Promise.all([tx.store.put(next), tx.done])

  return next
}

// Membuang operasi yang masih `pending` (mis. hapus transaksi yang belum
// pernah terkirim). Mengembalikan `false` bila sudah tidak `pending`.
export async function removePending(clientId: string) {
  const db = await getDb()
  const tx = db.transaction('outbox', 'readwrite')
  const operation = await tx.store.get(clientId)

  if (operation?.status !== 'pending') {
    await tx.done

    return false
  }

  await Promise.all([tx.store.delete(clientId), tx.done])

  return true
}

const ACKNOWLEDGED: readonly OutboxStatus[] = [
  'created',
  'updated',
  'deleted',
  'duplicate',
]

const NEEDS_ATTENTION: readonly OutboxStatus[] = ['conflict', 'rejected']

// Membuang operasi yang sudah dikonfirmasi server. `conflict` dan `rejected`
// disimpan sampai pengguna menutupnya. Mengembalikan jumlah yang dibuang.
export async function pruneAcknowledged() {
  const db = await getDb()
  const tx = db.transaction('outbox', 'readwrite')
  const index = tx.store.index('status')
  const done = (
    await Promise.all(ACKNOWLEDGED.map((status) => index.getAllKeys(status)))
  ).flat()

  await Promise.all([...done.map((key) => tx.store.delete(key)), tx.done])

  return done.length
}

// Operasi `conflict`/`rejected` yang belum ditutup pengguna, terlama dulu.
export async function listNeedsAttention() {
  const db = await getDb()
  const tx = db.transaction('outbox')
  const index = tx.store.index('status')
  const [conflicts, rejected] = await Promise.all([
    index.getAll('conflict'),
    index.getAll('rejected'),
    tx.done,
  ])

  return [...conflicts, ...rejected].sort((a, b) =>
    a.createdAt < b.createdAt ? -1 : 1,
  )
}

// Menutup operasi `conflict`/`rejected` (pengguna sudah melihatnya). Mengembalikan
// `false` bila operasi tidak ada atau bukan dalam status itu.
export async function dismiss(clientId: string) {
  const db = await getDb()
  const tx = db.transaction('outbox', 'readwrite')
  const operation = await tx.store.get(clientId)

  if (!operation || !NEEDS_ATTENTION.includes(operation.status)) {
    await tx.done

    return false
  }

  await Promise.all([tx.store.delete(clientId), tx.done])

  return true
}
