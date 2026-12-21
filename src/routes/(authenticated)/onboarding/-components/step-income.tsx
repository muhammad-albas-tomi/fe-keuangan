import { useState } from 'react'

import { IncomeForm } from '#/components/budget'
import { mapBudgetError } from '#/lib/budgets/errors'
import { useSaveBudget } from '#/lib/budgets/queries'
import type { BudgetDto } from '#/types/api/budget'

import { StepFrame } from './step-frame'

export interface StepIncomeProps {
  budget: BudgetDto | null
  onDone: () => void
  onSkip: () => void
}

/** Langkah 1: `PUT /budgets/current { income }` (F02-1). */
export function StepIncome({ budget, onDone, onSkip }: StepIncomeProps) {
  const save = useSaveBudget()
  const [income, setIncome] = useState<number | null>(budget?.income ?? null)
  const [error, setError] = useState<string | undefined>()
  const [formError, setFormError] = useState<string | undefined>()

  async function submit() {
    setFormError(undefined)

    if (income === null || income < 1) {
      setError('Isi pemasukan bulanan, atau pilih Lewati.')

      return
    }

    setError(undefined)

    if (income === budget?.income) {
      onDone()

      return
    }

    try {
      await save.mutateAsync({ income })
      onDone()
    } catch (caught) {
      const mapped = mapBudgetError(caught)

      setError(mapped.income)
      setFormError(
        mapped.income ? undefined : (mapped.form ?? mapped.fixedItemsTotal),
      )
    }
  }

  return (
    <StepFrame
      description="Dari sini batas harianmu dihitung."
      error={formError}
      pending={save.isPending}
      title="Berapa pemasukan bulananmu?"
      onSkip={onSkip}
      onSubmit={() => void submit()}
    >
      <IncomeForm
        disabled={save.isPending}
        error={error}
        income={income}
        onIncomeChange={(value) => {
          setIncome(value)
          setError(undefined)
        }}
      />
    </StepFrame>
  )
}
