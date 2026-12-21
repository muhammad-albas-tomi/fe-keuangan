import { getDb } from '#/lib/db/database'
import type { TransactionDto } from '#/types/api/transaction'

/**
 * Meng-upsert baris server ke cermin `transactions` dalam satu transaksi
 * IndexedDB. Baris lokal yang versinya lebih baru dipertahankan (§3.4): hasil
 * push dan halaman pull boleh tiba tidak berurutan, dan balasan lama tidak
 * boleh menimpa balasan yang lebih baru. Versi sama ditimpa (isinya sama).
 *
 * @returns `true` bila ada baris yang ditulis.
 */
export async function upsertTransactions(rows: readonly TransactionDto[]) {
  if (rows.length === 0) return false

  const db = await getDb()
  const tx = db.transaction('transactions', 'readwrite')
  let written = false

  for (const row of rows) {
    const local = await tx.store.get(row.id)

    if (local && local.version > row.version) continue

    await tx.store.put(row)
    written = true
  }

  await tx.done

  return written
}
