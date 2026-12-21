import { getDb } from '#/lib/db/database'
import { listNeedsAttention, listOpen } from '#/lib/db/outbox'
import type { OutboxOperation } from '#/lib/db/schema'
import type {
  LocalDate,
  TransactionDto,
  TransactionInput,
} from '#/types/api/transaction'

export type SyncState = 'synced' | 'pending' | 'conflict' | 'rejected'

/**
 * Baris transaksi untuk UI: cermin server + overlay outbox.
 *
 * - `pending`: ada operasi terbuka; data = cermin yang ditimpa operasi.
 * - `conflict` / `rejected`: data = cermin (server menang); perubahan lokal
 *   yang ditolak ada di `operation.data`. `rejected` pada operasi buat yang
 *   tidak pernah sampai ke server menampilkan data lokal dengan
 *   `onServer: false` dan `version: 0`.
 * - Baris tombstone hanya muncul bersama operasi `conflict`/`rejected`
 *   (mis. diedit offline, dihapus di perangkat lain).
 */
export type TransactionRow = TransactionDto & {
  syncState: SyncState
  // Ada di cermin server (termasuk tombstone).
  onServer: boolean
  // Operasi terbuka terakhir (pending) atau yang perlu tindakan.
  operation: OutboxOperation | null
}

export type TransactionFilter = {
  // Cocok dengan `accountId` atau `toAccountId` (transfer).
  accountId?: string
  categoryId?: string
  // Batas `occurredOn`, inklusif.
  from?: LocalDate
  to?: LocalDate
}

// Baris untuk transaksi yang belum ada di server (`version: 0`).
function fromOperation(
  operation: OutboxOperation,
  data: TransactionInput,
): TransactionDto {
  return {
    ...data,
    id: operation.id,
    clientId: operation.clientId,
    version: 0,
    createdAt: operation.createdAt,
    updatedAt: operation.createdAt,
    deletedAt: null,
  }
}

/**
 * Menggabungkan satu transaksi. `open` dan `attention` terlama dulu. `null`
 * bila baris tidak perlu tampil (dihapus, tombstone, atau tidak ada).
 */
export function overlayRow(
  mirror: TransactionDto | undefined,
  open: readonly OutboxOperation[],
  attention: readonly OutboxOperation[],
): TransactionRow | null {
  const onServer = mirror !== undefined
  // Operasi terbuka pada baris yang sudah dihapus server tidak berarti:
  // server akan membalas `conflict` (hapus menang).
  const effectiveOpen = mirror?.deletedAt ? [] : open
  const last = attention.at(-1) ?? null
  let row = mirror
  let operation: OutboxOperation | null = null
  let syncState: SyncState = 'synced'

  for (const op of effectiveOpen) {
    if (op.deleted) return null

    row = row ? { ...row, ...op.data } : fromOperation(op, op.data)
    operation = op
    syncState = 'pending'
  }

  if (!operation && last) {
    operation = last
    syncState = last.status === 'rejected' ? 'rejected' : 'conflict'
    row ??= last.data ? fromOperation(last, last.data) : undefined
  }

  if (!row) return null
  // Tombstone disembunyikan kecuali ada hal yang perlu ditindaklanjuti.
  if (row.deletedAt !== null && syncState === 'synced') return null

  return { ...row, syncState, onServer, operation }
}

function groupByEntity(operations: readonly OutboxOperation[]) {
  const groups = new Map<string, OutboxOperation[]>()

  for (const operation of operations) {
    const group = groups.get(operation.id)

    if (group) group.push(operation)
    else groups.set(operation.id, [operation])
  }

  return groups
}

function compareRows(a: TransactionRow, b: TransactionRow) {
  if (a.occurredOn !== b.occurredOn) return a.occurredOn < b.occurredOn ? 1 : -1

  const byTime = Date.parse(b.occurredAt) - Date.parse(a.occurredAt)

  if (byTime !== 0) return byTime

  return a.id < b.id ? 1 : -1
}

function matches(row: TransactionRow, filter: TransactionFilter) {
  const { accountId, categoryId, from, to } = filter

  return (
    (accountId === undefined ||
      row.accountId === accountId ||
      row.toAccountId === accountId) &&
    (categoryId === undefined || row.categoryId === categoryId) &&
    (from === undefined || row.occurredOn >= from) &&
    (to === undefined || row.occurredOn <= to)
  )
}

/**
 * Daftar transaksi (cermin + overlay), terbaru dulu: `occurredOn` DESC lalu
 * `occurredAt` DESC. Tanpa filter, hasilnya lengkap dan dipakai untuk saldo/U.
 */
export async function listTransactionsView(
  filter: TransactionFilter = {},
): Promise<TransactionRow[]> {
  // Outbox dibaca lebih dulu: pull menulis cermin sebelum operasi di-ack,
  // jadi urutan ini tidak pernah kehilangan baris di antara dua pembacaan.
  const [open, attention] = await Promise.all([
    listOpen(),
    listNeedsAttention(),
  ])
  const db = await getDb()
  const mirror = new Map(
    (await db.getAll('transactions')).map((row) => [row.id, row]),
  )
  const openById = groupByEntity(open)
  const attentionById = groupByEntity(attention)
  const ids = new Set([
    ...mirror.keys(),
    ...openById.keys(),
    ...attentionById.keys(),
  ])
  const rows: TransactionRow[] = []

  for (const id of ids) {
    const row = overlayRow(
      mirror.get(id),
      openById.get(id) ?? [],
      attentionById.get(id) ?? [],
    )

    if (row && matches(row, filter)) rows.push(row)
  }

  return rows.sort(compareRows)
}

/** Satu baris (cermin + overlay), atau `null` bila tidak tampil. */
export async function getTransactionRow(id: string) {
  const [open, attention] = await Promise.all([
    listOpen(),
    listNeedsAttention(),
  ])
  const db = await getDb()

  return overlayRow(
    await db.get('transactions', id),
    open.filter((operation) => operation.id === id),
    attention.filter((operation) => operation.id === id),
  )
}
