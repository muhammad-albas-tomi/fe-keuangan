import { useAccounts } from '#/lib/accounts/queries'
import { useBudget } from '#/lib/budgets/queries'
import { useGoals } from '#/lib/goals/queries'
import type { AccountDto } from '#/types/api/account'
import type { BudgetDto } from '#/types/api/budget'
import type { GoalDto } from '#/types/api/goal'

import { deriveOnboardingProgress } from './progress'
import type { OnboardingProgress } from './progress'

export type OnboardingData =
  | { status: 'loading' }
  | { status: 'error'; refetch: () => void }
  | {
      status: 'ready'
      budget: BudgetDto | null
      goals: GoalDto[]
      accounts: AccountDto[]
      progress: OnboardingProgress
      /** Offline atau data berasal dari cache: onboarding online-saja (A-14). */
      readOnly: boolean
    }

/** Anggaran, target, dan akun yang menentukan progres onboarding. */
export function useOnboardingData(): OnboardingData {
  const budget = useBudget()
  const goals = useGoals()
  const accounts = useAccounts()

  if (budget.isError || goals.isError || accounts.isError) {
    return {
      status: 'error',
      refetch: () => {
        if (budget.isError) void budget.refetch()
        if (goals.isError) void goals.refetch()
        if (accounts.isError) void accounts.refetch()
      },
    }
  }

  if (budget.isPending || goals.isPending || accounts.isPending) {
    return { status: 'loading' }
  }

  const accountList = accounts.data.accounts

  return {
    status: 'ready',
    budget: budget.data.budget,
    goals: goals.data.goals,
    accounts: accountList,
    progress: deriveOnboardingProgress({
      budget: budget.data.budget,
      goals: goals.data.goals,
      accounts: accountList,
    }),
    readOnly:
      budget.readOnly || goals.readOnly || accounts.data.source === 'cache',
  }
}
