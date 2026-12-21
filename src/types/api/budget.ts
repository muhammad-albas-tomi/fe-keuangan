import type { LocalDate } from './transaction'

// Kontrak §3.2 dan §3.3 sprint2-breakdown (F02, D-08, D-11, K-5, K-6).
export type FixedItemInput = {
  name: string // 1–50
  amount: number // 1..MAX_SAFE_INTEGER
  // Kategori `fixed` milik pengguna, atau null (A-26).
  categoryId: string | null
  dueDay: number | null // 1–31
}

export type FixedItemDto = FixedItemInput & { id: string }

export type AllocationDto = { categoryId: string; amount: number }

export type BudgetDto = {
  id: string
  periodStart: LocalDate
  periodEnd: LocalDate
  totalDays: number
  // P. null = belum diisi, tanpa F dan B_h (F02-4).
  income: number | null
  // T = Σ fixedItems.
  fixedTotal: number
  fixedItems: FixedItemDto[]
  // S terkunci untuk periode ini (K-6); 0 tanpa target tabungan utama.
  savingsTarget: number
  primaryGoalId: string | null
  // F; null bila income null.
  flexibleFund: number | null
  // max(0, P − T); null bila income null.
  maxRealistic: number | null
  // S > P − T (P atau T berubah setelah target dibuat).
  savingsRejected: boolean
  // Jatah periode ini (kategori fleksibel).
  allocations: AllocationDto[]
  allocationTotal: number
  // allocationTotal > F. Peringatan saja, tidak memblokir (D-11).
  overAllocated: boolean
  createdAt: string
  updatedAt: string
}

// PUT /budgets/current. `fixedItems` bila dikirim mengganti semua.
export type BudgetUpdateInput = {
  income?: number | null
  fixedItems?: FixedItemInput[]
}

// PUT /budgets/current/allocations/:categoryId. null = hapus jatah.
export type AllocationUpdateInput = { amount: number | null }

// POST /budgets/current/allocations/move
export type AllocationMoveInput = {
  fromCategoryId: string
  toCategoryId: string
  amount: number
}
