import type { TransactionRow } from '#/lib/transactions/view'

export type LastUsed = {
  accountId: string | null
  categoryId: string | null
}

/**
 * Akun dan kategori dari pencatatan terakhir (menurut waktu dibuat, bukan
 * tanggal transaksi, supaya mencatat transaksi tanggal lampau tidak mengubah
 * kebiasaan terbaru). Transfer dan penyesuaian tidak dihitung: bukan catatan
 * harian yang diketik pengguna.
 */
export function findLastUsed(rows: readonly TransactionRow[]): LastUsed {
  let latest: TransactionRow | null = null
  let latestExpense: TransactionRow | null = null

  for (const row of rows) {
    if (row.deletedAt !== null || row.source !== 'manual') continue
    if (row.type === 'transfer') continue

    if (latest === null || row.createdAt > latest.createdAt) latest = row

    if (
      row.type === 'expense' &&
      (latestExpense === null || row.createdAt > latestExpense.createdAt)
    ) {
      latestExpense = row
    }
  }

  return {
    accountId: latest?.accountId ?? null,
    categoryId: latestExpense?.categoryId ?? null,
  }
}
