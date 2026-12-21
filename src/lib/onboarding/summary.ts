import type { GoalDraft } from '#/lib/budgets/daily-limit'
import { previewOnboarding } from '#/lib/budgets/daily-limit'
import { findPrimaryGoal } from '#/lib/goals/select'
import { periodFor } from '#/shared/budget-engine/budget-engine'
import type { LocalDate } from '#/shared/budget-engine/budget-engine'
import type { BudgetDto } from '#/types/api/budget'
import type { GoalDto } from '#/types/api/goal'

export type OnboardingSummary =
  | {
      /** Pemasukan belum diisi: F dan B_h belum tersedia (F02-4). */
      ready: false
    }
  | {
      ready: true
      income: number
      fixedTotal: number
      /** S yang akan dikunci untuk periode ini. */
      savings: number
      /** F, boleh negatif bila target ditolak (BR-5). */
      flexibleFund: number
      /** B_h hari ini sebelum ada pengeluaran. */
      dailyLimit: number
      /** N: hari ini sampai akhir periode. */
      daysLeft: number
      rejected: boolean
      maxRealistic: number
      goalName: string | null
    }

function toGoalDraft(goal: GoalDto | null): GoalDraft | null {
  if (goal === null) return null

  if (goal.type === 'spending_cap') {
    return { type: 'spending_cap', targetAmount: goal.targetAmount }
  }

  return goal.deadline === null
    ? null
    : {
        type: 'savings',
        targetAmount: goal.targetAmount,
        savedAmount: goal.savedAmount,
        deadline: goal.deadline,
      }
}

/** Ringkasan F dan B_h sebelum "Mulai" (F02-3), lewat engine klien. */
export function buildOnboardingSummary(input: {
  budget: BudgetDto | null
  goals: ReadonlyArray<GoalDto>
  today: LocalDate
  periodStartDay: number
}): OnboardingSummary {
  const { budget, goals, today, periodStartDay } = input

  if (budget === null || budget.income === null) return { ready: false }

  const primary = findPrimaryGoal([...goals])
  const preview = previewOnboarding({
    income: budget.income,
    fixedTotal: budget.fixedTotal,
    goal: toGoalDraft(primary),
    today,
    periodStartDay,
  })

  return {
    ready: true,
    income: budget.income,
    fixedTotal: budget.fixedTotal,
    savings: preview.S,
    flexibleFund: preview.F,
    dailyLimit: preview.limit,
    daysLeft: periodFor({ today, periodStartDay }).daysLeft,
    rejected: preview.rejected,
    maxRealistic: preview.maxRealistic,
    goalName: primary?.name ?? null,
  }
}
