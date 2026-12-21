import type {
  FixedItemDraft,
  FixedItemFieldErrors,
  FixedItemsErrors,
} from '#/components/budget'
import type { BudgetFormErrors } from '#/lib/budgets/errors'
import type { FixedItemInput } from '#/types/api/budget'

/**
 * Tanda tangan butir tanpa memandang urutan: server mengurutkan ulang
 * (`dueDay`, nama), jadi urutan kiriman tidak sama dengan urutan respons.
 */
export function fixedItemsSignature(
  items: ReadonlyArray<FixedItemInput>,
): string {
  return JSON.stringify(
    items
      .map(({ name, amount, categoryId, dueDay }) =>
        JSON.stringify([name, amount, categoryId, dueDay]),
      )
      .sort(),
  )
}

/**
 * Error server menunjuk indeks butir yang dikirim; semua butir terkirim sesuai
 * urutan isian (validasi klien lolos lebih dulu), jadi indeks = urutan isian.
 */
export function toFixedItemsErrors(
  errors: BudgetFormErrors,
  drafts: ReadonlyArray<FixedItemDraft>,
): FixedItemsErrors {
  const result: FixedItemsErrors = {}
  const byKey: Record<string, FixedItemFieldErrors> = {}

  for (const [index, fields] of Object.entries(errors.fixedItems ?? {})) {
    const draft = drafts.at(Number(index))

    if (draft === undefined) continue

    byKey[draft.key] = {
      name: fields.name ?? fields.categoryId,
      amount: fields.amount,
      dueDay: fields.dueDay,
    }
  }

  if (Object.keys(byKey).length > 0) result.byKey = byKey

  const form = errors.fixedItemsTotal ?? errors.form ?? errors.income

  if (form !== undefined) result.form = form

  return result
}
