// Kontrak §3.2 sprint2-breakdown (F05). Jangan ubah tanpa mengubah kontrak BE.

// Tanggal lokal pengguna, 'YYYY-MM-DD' (D-06).
export type LocalDate = string

export type TransactionType = 'expense' | 'income' | 'transfer'

// `recurring`: dibuat worker dari aturan berulang (F08, kontrak §3.1 sprint3).
// Klien tidak boleh membuatnya (`sourceNotAllowed`); update wajib membawa
// `source` baris di server apa adanya (`sourceImmutable`, kontrak §4 sprint3).
export type TransactionSource = 'manual' | 'adjustment' | 'recurring'

export type TransactionInput = {
  type: TransactionType
  source: TransactionSource
  accountId: string
  // Wajib untuk transfer, null selain itu.
  toAccountId: string | null
  // Expense manual/recurring: wajib. Income, transfer, adjustment: null (K-8).
  categoryId: string | null
  amount: number // 1..MAX_SAFE_INTEGER
  // Tanggal anggaran, sumber U (K-4).
  occurredOn: LocalDate
  // ISO 8601 ber-offset, waktu dicatat di perangkat (urutan dalam hari).
  occurredAt: string
  note: string | null // ≤ 200, di-trim, '' → null
}

export type TransactionDto = TransactionInput & {
  id: string // UUID dibuat klien
  clientId: string // clientId operasi create
  version: number // 1 saat dibuat, +1 setiap perubahan server
  createdAt: string
  updatedAt: string
  // Tombstone (soft delete); disimpan permanen selama MVP (A-23).
  deletedAt: string | null
}
