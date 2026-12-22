import type { TransactionFormInitial } from '#/components/transactions'
import {
  formatLocalDate,
  shiftLocalDate,
} from '#/components/transactions/transaction-values'
import type { TransactionRow } from '#/lib/transactions/view'
import type { LocalDate, TransactionInput } from '#/types/api/transaction'

/** Banyaknya baris yang tampil sekaligus; sisanya lewat "Tampilkan lebih banyak". */
export const PAGE_SIZE = 100

const weekdayFormatter = new Intl.DateTimeFormat('id-ID', {
  weekday: 'short',
  timeZone: 'UTC',
})

/** `Hari ini, 21 Des 2026` / `Kemarin, 20 Des 2026` / `Sen, 14 Des 2026`. */
export function dayLabel(date: LocalDate, today: LocalDate): string {
  const [year, month, day] = date.split('-').map(Number)
  const prefix =
    date === today
      ? 'Hari ini'
      : date === shiftLocalDate(today, -1)
        ? 'Kemarin'
        : weekdayFormatter.format(new Date(Date.UTC(year, month - 1, day)))

  return `${prefix}, ${formatLocalDate(date)}`
}

export type DayGroup = {
  date: LocalDate
  rows: TransactionRow[]
  /**
   * Total pengeluaran hari itu, manual dan berulang (transfer dan penyesuaian
   * tidak dihitung).
   */
  outflow: number
}

// Selaras dengan saldo dan U di `lib/transactions/selectors`: baris yang
// dihapus, atau ditolak tanpa pernah sampai ke server, tidak dihitung.
function countsAsOutflow(row: TransactionRow) {
  return (
    row.type === 'expense' &&
    row.source !== 'adjustment' &&
    row.deletedAt === null &&
    (row.onServer || row.syncState === 'pending')
  )
}

/** Mengelompokkan baris (sudah urut terbaru dulu) per `occurredOn`. */
export function groupByDay(rows: readonly TransactionRow[]): DayGroup[] {
  const groups: DayGroup[] = []

  for (const row of rows) {
    let group = groups.at(-1)

    if (group?.date !== row.occurredOn) {
      group = { date: row.occurredOn, rows: [], outflow: 0 }
      groups.push(group)
    }

    group.rows.push(row)
    if (countsAsOutflow(row)) group.outflow += row.amount
  }

  return groups
}

/**
 * Memotong daftar per hari utuh sampai sedikitnya `minRows` baris, supaya
 * total keluar sebuah hari tidak pernah dihitung dari separuh barisnya.
 */
export function takeDays(
  groups: readonly DayGroup[],
  minRows: number,
): DayGroup[] {
  const taken: DayGroup[] = []
  let count = 0

  for (const group of groups) {
    if (count >= minRows) break

    taken.push(group)
    count += group.rows.length
  }

  return taken
}

/**
 * Isi awal `TransactionForm`. `null` untuk transfer dan penyesuaian saldo:
 * form belum menanganinya. Transaksi berulang (hasil worker) diubah lewat form
 * yang sama; repositori tetap mengirim `source: 'recurring'` (kontrak §4 sprint3).
 */
export function formInitialOf(
  data: TransactionInput,
): TransactionFormInitial | null {
  if (data.source === 'adjustment' || data.type === 'transfer') return null

  return {
    type: data.type,
    accountId: data.accountId,
    categoryId: data.categoryId,
    amount: data.amount,
    occurredOn: data.occurredOn,
    occurredAt: data.occurredAt,
    note: data.note,
  }
}

export function rowTitle(
  row: TransactionInput,
  categoryNames: ReadonlyMap<string, string>,
): string {
  if (row.source === 'adjustment') return 'Penyesuaian saldo'
  if (row.type === 'transfer') return 'Transfer'
  if (row.type === 'income') return 'Pemasukan'

  return (
    (row.categoryId === null ? undefined : categoryNames.get(row.categoryId)) ??
    'Pengeluaran'
  )
}

/**
 * Akun (transfer: `asal → tujuan`), penanda `Berulang` untuk transaksi hasil
 * aturan berulang, dan catatan, dipisah titik tengah.
 */
export function rowSubtitle(
  row: TransactionInput,
  accountNames: ReadonlyMap<string, string>,
): string {
  const from = accountNames.get(row.accountId)
  const to =
    row.toAccountId === null ? undefined : accountNames.get(row.toAccountId)

  return [
    from && to ? `${from} → ${to}` : from,
    row.source === 'recurring' ? 'Berulang' : null,
    row.note,
  ]
    .filter(Boolean)
    .join(' · ')
}
