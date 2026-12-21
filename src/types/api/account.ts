// Kontrak §2.2 sprint1-breakdown (F04). Jangan ubah tanpa mengubah kontrak BE.
export type AccountType = 'cash' | 'bank' | 'ewallet'

export type AccountDto = {
  id: string
  name: string
  type: AccountType
  icon: string // kunci ikon, pola ^[a-z0-9-]{1,32}$, daftar dikelola FE
  openingBalance: number // ≥ 0
  balance: number // S1: = openingBalance (belum ada transaksi). S2: rumus F04-4.
  archivedAt: string | null
  createdAt: string
  updatedAt: string
}
