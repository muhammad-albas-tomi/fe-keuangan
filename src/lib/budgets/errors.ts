import { NETWORK_ERROR_MESSAGE } from '#/lib/auth'
import { ApiError, getMessageByCode } from '#/lib/errors/api-error'

export type FixedItemField = 'name' | 'amount' | 'categoryId' | 'dueDay'

export type FixedItemFieldErrors = Partial<Record<FixedItemField, string>>

export type BudgetFormErrors = {
  income?: string
  /** Pesan per butir, kunci = indeks butir di `fixedItems` yang dikirim. */
  fixedItems?: Record<number, FixedItemFieldErrors>
  /** Pesan untuk daftar butir secara keseluruhan (mis. total di atas batas). */
  fixedItemsTotal?: string
  form?: string
}

const ITEM_ATTR = /^fixedItems\[(\d+)\]\.(name|amount|categoryId|dueDay)$/

/**
 * Memetakan error `PUT /budgets/current` ke pesan per field. `attr` butir
 * tagihan berindeks (`fixedItems[2].amount`); `fixedItems` tanpa indeks berarti
 * kesalahan pada keseluruhan daftar. Sisanya jadi pesan form.
 */
export function mapBudgetError(error: unknown): BudgetFormErrors {
  if (!(error instanceof ApiError)) {
    return { form: getMessageByCode(null) }
  }

  if (error.isNetworkError()) return { form: NETWORK_ERROR_MESSAGE }

  const result: BudgetFormErrors = {}

  for (const item of error.errors) {
    const message = getMessageByCode(item.code, item.detail ?? undefined)
    const itemMatch = item.attr ? ITEM_ATTR.exec(item.attr) : null

    if (itemMatch) {
      const index = Number(itemMatch[1])
      const field = itemMatch[2] as FixedItemField
      const items = (result.fixedItems ??= {})

      items[index] ??= {}
      items[index][field] ??= message
    } else if (item.attr === 'income') {
      result.income ??= message
    } else if (item.attr === 'fixedItems') {
      result.fixedItemsTotal ??= message
    } else {
      result.form ??= message
    }
  }

  return Object.keys(result).length > 0
    ? result
    : { form: getMessageByCode(null) }
}
