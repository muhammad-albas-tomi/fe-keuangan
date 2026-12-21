// Kontrak §3.2 sprint2-breakdown (F05). Jangan ubah tanpa mengubah kontrak BE.

// Tanggal lokal pengguna, 'YYYY-MM-DD' (D-06).
export type LocalDate = string

export type TransactionType = 'expense' | 'income' | 'transfer'

// 'recurring' ditambahkan di Sprint 3 (F08).
export type TransactionSource = 'manual' | 'adjustment'

export type TransactionInput = {
  type: TransactionType
  source: TransactionSource
  accountId: string
  // Wajib untuk transfer, null selain itu.
  toAccountId: string | null
  // Expense manual: wajib. Income, transfer, adjustment: null (K-8).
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
