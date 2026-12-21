import { useState } from 'react'

import {
  FixedItemsEditor,
  toFixedItemDrafts,
  validateFixedItems,
} from '#/components/budget'
import type { FixedItemDraft, FixedItemsErrors } from '#/components/budget'
import { mapBudgetError } from '#/lib/budgets/errors'
import { useSaveBudget } from '#/lib/budgets/queries'
import { useCategories } from '#/lib/categories/queries'
import {
  fixedItemsSignature,
  toFixedItemsErrors,
} from '#/lib/onboarding/fixed-items'
import type { BudgetDto } from '#/types/api/budget'

import { StepFrame } from './step-frame'

export interface StepFixedProps {
  budget: BudgetDto | null
  onDone: () => void
  onSkip: () => void
}

/** Langkah 2: `PUT /budgets/current { fixedItems }` dengan saran kategori `fixed` (F02-2). */
export function StepFixed({ budget, onDone, onSkip }: StepFixedProps) {
  const save = useSaveBudget()
  const categories = useCategories()
  const [items, setItems] = useState<FixedItemDraft[]>(() =>
    toFixedItemDrafts(budget?.fixedItems ?? []),
  )
  const [errors, setErrors] = useState<FixedItemsErrors>({})

  async function submit() {
    const result = validateFixedItems(items)

    if (!result.ok) {
      setErrors(result.errors)

      return
    }

    setErrors({})

    const unchanged =
      budget === null
        ? result.items.length === 0
        : fixedItemsSignature(budget.fixedItems) ===
          fixedItemsSignature(result.items)

    if (unchanged) {
      onDone()

      return
    }

    try {
      await save.mutateAsync({ fixedItems: result.items })
      onDone()
    } catch (caught) {
      setErrors(toFixedItemsErrors(mapBudgetError(caught), items))
    }
  }

  return (
    <StepFrame
      description="Sewa, listrik, internet, cicilan, langganan. Dipotong dulu dari pemasukan."
      pending={save.isPending}
      title="Apa saja tagihan tetapmu?"
      onSkip={onSkip}
      onSubmit={() => void submit()}
    >
      <FixedItemsEditor
        categories={categories.data?.categories}
        categoriesFailed={categories.isError}
        disabled={save.isPending}
        errors={errors}
        items={items}
        onChange={(next) => {
          setItems(next)
          setErrors({})
        }}
      />
    </StepFrame>
  )
}
