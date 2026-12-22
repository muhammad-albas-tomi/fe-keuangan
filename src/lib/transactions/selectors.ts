import type { AccountDto } from '#/types/api/account'
import type { CategoryDto } from '#/types/api/category'
import type { LocalDate } from '#/types/api/transaction'

import type { TransactionRow } from './view'

// Baris yang ikut dihitung: belum dihapus dan ada di server atau menunggu
// dikirim. `rejected` yang tidak pernah sampai ke server tidak dihitung
// (server pun tidak menghitungnya).
function counts(row: TransactionRow) {
  return row.deletedAt === null && (row.onServer || row.syncState === 'pending')
}

/**
 * Saldo per akun (F04-4, §3.5):
 * `openingBalance + Σincome − Σexpense − Σtransfer(asal) + Σtransfer(tujuan)`.
 * Penyesuaian dihitung sebagai income/expense. `view` harus daftar lengkap
 * (tanpa filter). Hanya akun di `accounts` yang muncul di hasil.
 */
export function accountBalances(
  accounts: readonly AccountDto[],
  view: readonly TransactionRow[],
) {
  const balances = new Map(
    accounts.map((account) => [account.id, account.openingBalance]),
  )
  const add = (accountId: string | null, delta: number) => {
    const balance = accountId === null ? undefined : balances.get(accountId)

    if (accountId !== null && balance !== undefined) {
      balances.set(accountId, balance + delta)
    }
  }

  for (const row of view) {
    if (!counts(row)) continue

    if (row.type === 'income') add(row.accountId, row.amount)
    else if (row.type === 'expense') add(row.accountId, -row.amount)
    else {
      add(row.accountId, -row.amount)
      add(row.toAccountId, row.amount)
    }
  }

  return balances
}

/**
 * Id kategori fleksibel menurut `kind` yang berlaku sekarang (A-17), termasuk
 * yang diarsipkan. Pasangan `countsAsFlexibleSpend`.
 */
export function flexibleCategoryIds(
  categories: readonly CategoryDto[],
): Set<string> {
  return new Set(
    categories
      .filter((category) => category.kind === 'flexible')
      .map((category) => category.id),
  )
}

/**
 * Baris yang dihitung sebagai belanja fleksibel (U, F06-2, BR-2): belum
 * dihapus, ada di server atau masih di antrean, `expense` bukan penyesuaian
 * (manual dan berulang, kontrak §4 sprint3), kategori di `flexibleIds`. Tanpa
 * syarat tanggal; pemanggil memotong periode. Satu aturan untuk U Beranda
 * (`flexibleSpending`) dan terpakai amplop (`envelopeUsage`).
 */
export function countsAsFlexibleSpend(
  row: TransactionRow,
  flexibleIds: ReadonlySet<string>,
): row is TransactionRow & { categoryId: string } {
  return (
    counts(row) &&
    row.type === 'expense' &&
    row.source !== 'adjustment' &&
    row.categoryId !== null &&
    flexibleIds.has(row.categoryId)
  )
}

export type FlexibleSpending = { spentBeforeToday: number; spentToday: number }

/**
 * U (F06-2, BR-2): jumlah baris `countsAsFlexibleSpend`. `spentBeforeToday` =
 * `occurredOn ∈ [periodStart, today − 1]`, `spentToday` = `occurredOn = today`.
 */
export function flexibleSpending(
  view: readonly TransactionRow[],
  categories: readonly CategoryDto[],
  { periodStart, today }: { periodStart: LocalDate; today: LocalDate },
): FlexibleSpending {
  const flexible = flexibleCategoryIds(categories)
  let spentBeforeToday = 0
  let spentToday = 0

  for (const row of view) {
    if (!countsAsFlexibleSpend(row, flexible)) continue

    if (row.occurredOn === today) spentToday += row.amount
    else if (row.occurredOn >= periodStart && row.occurredOn < today) {
      spentBeforeToday += row.amount
    }
  }

  return { spentBeforeToday, spentToday }
}
