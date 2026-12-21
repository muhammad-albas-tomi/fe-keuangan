import { getDb } from './database'
import type {
  OutboxEntity,
  OutboxOperation,
  OutboxPayload,
  OutboxResultStatus,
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
