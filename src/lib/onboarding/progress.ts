import type { AccountDto } from '#/types/api/account'
import type { BudgetDto } from '#/types/api/budget'
import type { GoalDto } from '#/types/api/goal'

export type OnboardingStep = 1 | 2 | 3 | 4

export const ONBOARDING_STEPS: ReadonlyArray<OnboardingStep> = [1, 2, 3, 4]

/** Nama langkah untuk tajuk dan kartu "lanjutkan". */
export const ONBOARDING_STEP_NAME: Record<OnboardingStep, string> = {
  1: 'Pemasukan',
  2: 'Tagihan tetap',
  3: 'Target tabungan',
  4: 'Saldo awal akun',
}

export type OnboardingProgress = {
  done: Record<OnboardingStep, boolean>
  /** Langkah pertama yang datanya kosong; `null` bila semuanya terisi. */
  nextStep: OnboardingStep | null
}

/**
 * Progres diturunkan dari data server (A-29), bukan disimpan: langkah selesai
 * bila datanya ada, apa pun cara datanya sampai di sana.
 */
export function deriveOnboardingProgress(input: {
  budget: BudgetDto | null
  goals: ReadonlyArray<GoalDto>
  accounts: ReadonlyArray<AccountDto>
}): OnboardingProgress {
  const { budget, goals, accounts } = input
  const done: Record<OnboardingStep, boolean> = {
    1: budget !== null && budget.income !== null,
    2: budget !== null && budget.fixedItems.length > 0,
    3: goals.some(
      (goal) => goal.type === 'savings' && goal.archivedAt === null,
    ),
    4: accounts.some((account) => account.archivedAt === null),
  }

  return {
    done,
    nextStep: ONBOARDING_STEPS.find((step) => !done[step]) ?? null,
  }
}
