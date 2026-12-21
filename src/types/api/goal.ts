import type { LocalDate } from './transaction'

// Kontrak §3.2 dan §3.3 sprint2-breakdown (F03, D-03, D-04, D-12).
export type GoalType = 'savings' | 'spending_cap'

export type GoalDto = {
  id: string
  type: GoalType
  name: string // 1–50
  // savings: X. spending_cap: C.
  targetAmount: number
  // spending_cap: selalu 0.
  savedAmount: number
  // savings: wajib. spending_cap: null.
  deadline: LocalDate | null
  isPrimary: boolean
  // savings: savingsNeed().amount hari ini. spending_cap: null.
  monthlyNeed: number | null
  // savings: min(100, floor(saved·100/target)).
  // spending_cap: floor(U_periode·100/C), boleh > 100 (A-27).
  progressPercent: number
  // A-19. null = "Belum cukup data".
  estimatedDate: LocalDate | null
  archivedAt: string | null
  createdAt: string
  updatedAt: string
}

export type GoalStatus = 'active' | 'archived' | 'all'

// POST /goals
export type GoalCreateInput = {
  type: GoalType
  name: string
  targetAmount: number
  // Tidak boleh selain 0 untuk spending_cap (`savedAmountNotAllowed`).
  savedAmount?: number
  deadline?: LocalDate | null
  isPrimary?: boolean
}

// PATCH /goals/:id
export type GoalUpdateInput = {
  name?: string
  targetAmount?: number
  savedAmount?: number
  deadline?: LocalDate | null
  isPrimary?: true
  archived?: boolean
}
