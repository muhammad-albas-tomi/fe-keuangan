import { useState } from 'react'

import {
  EMPTY_GOAL_VALUES,
  GoalForm,
  validateGoalForm,
} from '#/components/budget'
import type {
  GoalContext,
  GoalFormErrors,
  GoalFormValues,
} from '#/components/budget'
import { mapGoalError } from '#/lib/goals/errors'
import { useSaveGoal } from '#/lib/goals/queries'
import {
  diffGoal,
  findOnboardingGoal,
  goalToFormValues,
  toGoalFormErrors,
} from '#/lib/onboarding/goal'
import type { BudgetDto } from '#/types/api/budget'
import type { GoalDto } from '#/types/api/goal'
import type { LocalDate } from '#/shared/budget-engine/budget-engine'

import { StepFrame } from './step-frame'

export interface StepGoalProps {
  budget: BudgetDto | null
  goals: ReadonlyArray<GoalDto>
  today: LocalDate
  periodStartDay: number
  onDone: () => void
  onSkip: () => void
}

/**
 * Langkah 3: `POST /goals` target tabungan utama (F03-5). Bila target sudah
 * ada (melanjutkan), isiannya diubah lewat `PATCH`.
 */
export function StepGoal({
  budget,
  goals,
  today,
  periodStartDay,
  onDone,
  onSkip,
}: StepGoalProps) {
  const save = useSaveGoal()
  const existing = findOnboardingGoal(goals)
  const [values, setValues] = useState<GoalFormValues>(() =>
    existing ? goalToFormValues(existing) : EMPTY_GOAL_VALUES,
  )
  const [errors, setErrors] = useState<GoalFormErrors>({})
  const context: GoalContext = {
    income: budget?.income ?? null,
    fixedTotal: budget?.fixedTotal ?? 0,
    today,
    periodStartDay,
  }

  async function submit() {
    const result = validateGoalForm(values, context)

    if (!result.ok) {
      setErrors(result.errors)

      return
    }

    setErrors({})

    try {
      if (existing === null) {
        await save.mutateAsync({ input: { ...result.input, isPrimary: true } })
      } else {
        const patch = diffGoal(existing, result.input)

        if (Object.keys(patch).length > 0) {
          await save.mutateAsync({ id: existing.id, input: patch })
        }
      }

      onDone()
    } catch (caught) {
      setErrors(toGoalFormErrors(mapGoalError(caught)))
    }
  }

  return (
    <StepFrame
      description="Mau menabung untuk apa? Kebutuhan per bulannya dipotong dari dana fleksibelmu."
      pending={save.isPending}
      title="Punya target tabungan?"
      onSkip={onSkip}
      onSubmit={() => void submit()}
    >
      <GoalForm
        context={context}
        disabled={save.isPending}
        errors={errors}
        lockType
        values={values}
        onChange={(next) => {
          setValues(next)
          setErrors({})
        }}
      />
    </StepFrame>
  )
}
