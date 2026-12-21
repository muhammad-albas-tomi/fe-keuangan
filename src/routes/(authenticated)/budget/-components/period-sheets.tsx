import { useId, useState } from 'react'
import type { FormEvent } from 'react'

import {
  FixedItemsEditor,
  IncomeForm,
  toFixedItemDrafts,
  validateFixedItems,
} from '#/components/budget'
import type { FixedItemDraft, FixedItemsErrors } from '#/components/budget'
import { Button, Sheet } from '#/components/ui'
import { mapBudgetError } from '#/lib/budgets/errors'
import type { BudgetFormErrors } from '#/lib/budgets/errors'
import { useSaveBudget } from '#/lib/budgets/queries'
import type { BudgetDto } from '#/types/api/budget'
import type { CategoryDto } from '#/types/api/category'

export interface IncomeSheetProps {
  /** `null` = belum ada anggaran; menyimpan membuat periode berjalan. */
  budget: BudgetDto | null
  onClose: () => void
}

// Dipasang hanya selama terbuka, sehingga isian selalu mulai dari nilai awal.
export function IncomeSheet({ budget, onClose }: IncomeSheetProps) {
  const formId = useId()
  const save = useSaveBudget()
  const [income, setIncome] = useState<number | null>(budget?.income ?? null)
  const [error, setError] = useState<string>()

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (income === null) {
      setError('Isi pemasukan bulanan, boleh Rp 0.')

      return
    }

    if (income === budget?.income) {
      onClose()

      return
    }

    try {
      await save.mutateAsync({ income })
      onClose()
    } catch (caught) {
      const errors = mapBudgetError(caught)

      setError(errors.income ?? errors.form)
    }
  }

  return (
    <Sheet
      dismissible={!save.isPending}
      footer={
        <>
          <Button disabled={save.isPending} variant="outline" onClick={onClose}>
            Batal
          </Button>
          <Button
            form={formId}
            loading={save.isPending}
            loadingText="Menyimpan…"
            type="submit"
          >
            Simpan
          </Button>
        </>
      }
      open
      title="Ubah pemasukan"
      onClose={onClose}
    >
      <form id={formId} noValidate onSubmit={handleSubmit}>
        <IncomeForm
          error={error}
          income={income}
          onIncomeChange={(value) => {
            setError(undefined)
            setIncome(value)
          }}
        />
      </form>
    </Sheet>
  )
}

export interface FixedItemsSheetProps {
  budget: BudgetDto
  /** `undefined` = masih dimuat. */
  categories: ReadonlyArray<CategoryDto> | undefined
  categoriesFailed: boolean
  onClose: () => void
}

/**
 * Galat server per butir (indeks kiriman) menjadi galat per baris; `categoryId`
 * tidak punya isian sendiri, jadi ikut pesan umum.
 */
function toItemsErrors(
  errors: BudgetFormErrors,
  drafts: ReadonlyArray<FixedItemDraft>,
): FixedItemsErrors {
  const byKey: NonNullable<FixedItemsErrors['byKey']> = {}
  let form = errors.fixedItemsTotal ?? errors.form ?? errors.income

  for (const [index, fields] of Object.entries(errors.fixedItems ?? {})) {
    const key = drafts.at(Number(index))?.key
    const { categoryId, ...rest } = fields

    if (key !== undefined && Object.keys(rest).length > 0) byKey[key] = rest
    form ??= categoryId
  }

  return { form, byKey }
}

export function FixedItemsSheet({
  budget,
  categories,
  categoriesFailed,
  onClose,
}: FixedItemsSheetProps) {
  const formId = useId()
  const save = useSaveBudget()
  const [items, setItems] = useState(() => toFixedItemDrafts(budget.fixedItems))
  const [errors, setErrors] = useState<FixedItemsErrors>({})

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    const result = validateFixedItems(items)

    if (!result.ok) {
      setErrors(result.errors)

      return
    }

    setErrors({})

    try {
      await save.mutateAsync({ fixedItems: result.items })
      onClose()
    } catch (caught) {
      setErrors(toItemsErrors(mapBudgetError(caught), items))
    }
  }

  return (
    <Sheet
      dismissible={!save.isPending}
      footer={
        <>
          <Button disabled={save.isPending} variant="outline" onClick={onClose}>
            Batal
          </Button>
          <Button
            form={formId}
            loading={save.isPending}
            loadingText="Menyimpan…"
            type="submit"
          >
            Simpan
          </Button>
        </>
      }
      open
      title="Ubah tagihan tetap"
      onClose={onClose}
    >
      <form id={formId} noValidate onSubmit={handleSubmit}>
        <FixedItemsEditor
          categories={categories}
          categoriesFailed={categoriesFailed}
          disabled={save.isPending}
          errors={errors}
          items={items}
          onChange={setItems}
        />
      </form>
    </Sheet>
  )
}
