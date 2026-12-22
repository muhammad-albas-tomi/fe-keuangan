import { notifyDataChanged } from '#/lib/db/changes'
import {
  dismiss,
  enqueue,
  findOpenByEntityId,
  listNeedsAttention,
  removePending,
  replacePendingData,
} from '#/lib/db/outbox'
import type { OutboxOperation } from '#/lib/db/schema'
import type { TransactionInput } from '#/types/api/transaction'

import { requestSync } from './sync-trigger'
import { toOffsetIso } from './time'
import { getTransactionRow } from './view'

/** Isi form catat. `occurredAt` diisi repositori dari jam perangkat. */
export type TransactionDraft = Omit<TransactionInput, 'occurredAt'>

/**
 * Isi form ubah. Tanpa `occurredAt`, urutan dalam hari tidak berubah. Tanpa
 * `source`: asal transaksi tidak bisa diubah (kontrak §4 sprint3,
 * `sourceImmutable`), jadi selalu diambil dari baris yang diubah.
 */
export type TransactionEdit = Omit<TransactionDraft, 'source'> & {
  occurredAt?: string
}

function toInput(
  draft: TransactionDraft,
  occurredAt: string,
): TransactionInput {
  // Kontrak §3.6: note di-trim, '' → null.
  return { ...draft, occurredAt, note: draft.note?.trim() || null }
}

// Setiap tulis: beri tahu pembaca (tab ini dan tab lain), lalu minta sinkron.
function committed() {
  notifyDataChanged('outbox')
  requestSync()
}

// Pengguna sudah menindaklanjuti baris ini (ubah/hapus), jadi catatan
// `conflict`/`rejected` lamanya ditutup.
async function dismissAttention(id: string) {
  const stale = (await listNeedsAttention()).filter(
    (operation) => operation.id === id,
  )

  await Promise.all(stale.map(({ clientId }) => dismiss(clientId)))
}

// §3.4: `baseVersion` untuk operasi yang mengikuti operasi `sending`.
function afterSending(sending: OutboxOperation) {
  return sending.baseVersion === null ? 1 : sending.baseVersion + 1
}

/** Mencatat transaksi baru (offline-first). Mengembalikan `id` yang dibuat. */
export async function recordTransaction(
  draft: TransactionDraft,
  now = new Date(),
) {
  const id = crypto.randomUUID()

  await enqueue({
    entity: 'transaction',
    id,
    baseVersion: null,
    data: toInput(draft, toOffsetIso(now)),
  })
  committed()

  return id
}

/**
 * Mengubah transaksi dengan keadaan penuh. Penggabungan outbox mengikuti
 * §3.4: operasi `pending` ditimpa datanya; setelah operasi `sending` atau
 * tanpa operasi dibuat update baru. `source` baris dikirim apa adanya
 * (`manual`, `adjustment`, `recurring`), apa pun isi `edit`. Melempar bila
 * transaksi tidak ada atau sudah dihapus.
 */
export async function editTransaction(id: string, edit: TransactionEdit) {
  const row = await getTransactionRow(id)

  if (!row || row.deletedAt !== null) {
    throw new Error(`Transaksi ${id} tidak ada atau sudah dihapus`)
  }

  const data = toInput(
    { ...edit, source: row.source },
    edit.occurredAt ?? row.occurredAt,
  )
  let open = await findOpenByEntityId(id)

  if (open?.status === 'pending') {
    // Gagal bila operasi baru saja diklaim runner: lanjut sebagai `sending`.
    if (await replacePendingData(open.clientId, data)) {
      await dismissAttention(id)
      committed()

      return
    }

    open = await findOpenByEntityId(id)
  }

  await enqueue({
    entity: 'transaction',
    id,
    // Tanpa operasi dan tanpa cermin = buat ulang transaksi yang ditolak.
    baseVersion: open ? afterSending(open) : row.onServer ? row.version : null,
    data,
  })
  await dismissAttention(id)
  committed()
}

/**
 * Menghapus transaksi. Operasi buat yang belum pernah dikirim cukup dibuang
 * (baris lenyap); selain itu antre `delete` (server: hapus menang). Idempoten.
 */
export async function deleteTransaction(id: string) {
  const row = await getTransactionRow(id)
  let open = await findOpenByEntityId(id)

  if (open?.deleted) return

  if (open?.status === 'pending' && (await removePending(open.clientId))) {
    // Update `pending` digantikan hapus; buat `pending` tidak perlu dikirim.
    if (open.baseVersion === null) {
      await dismissAttention(id)
      committed()

      return
    }

    await enqueue({
      entity: 'transaction',
      id,
      baseVersion: open.baseVersion,
      deleted: true,
    })
  } else {
    open = await findOpenByEntityId(id)

    const base = open ? afterSending(open) : row?.version

    // Tanpa operasi terbuka dan tanpa baris di server (mis. buat yang ditolak
    // atau tombstone) tidak ada yang perlu dihapus di server.
    if (open || (row?.onServer && row.deletedAt === null)) {
      await enqueue({
        entity: 'transaction',
        id,
        baseVersion: base ?? null,
        deleted: true,
      })
    }
  }

  await dismissAttention(id)
  committed()
}

/**
 * Menutup operasi `conflict`/`rejected` (pengguna sudah melihatnya atau
 * memilih membuang perubahannya). Mengembalikan `false` bila tidak ada.
 */
export async function discardOperation(clientId: string) {
  const dismissed = await dismiss(clientId)

  if (dismissed) notifyDataChanged('outbox')

  return dismissed
}
