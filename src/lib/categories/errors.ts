import { NETWORK_ERROR_MESSAGE } from '#/lib/auth'
import { ApiError, getMessageByCode } from '#/lib/errors/api-error'

import type { CategoryFieldErrors } from './form'

export type CategoryFormErrors = CategoryFieldErrors & { form?: string }

const FIELDS = new Set<string>(['name', 'monthlyLimit'])

/** Memetakan error API ke pesan per field; sisanya jadi pesan form. */
export function mapCategoryError(error: unknown): CategoryFormErrors {
  if (!(error instanceof ApiError)) {
    return { form: getMessageByCode(null) }
  }

  if (error.isNetworkError()) return { form: NETWORK_ERROR_MESSAGE }

  const result: CategoryFormErrors = {}

  for (const item of error.errors) {
    const message = getMessageByCode(item.code, item.detail ?? undefined)

    // Nama bentrok bisa datang tanpa `attr`, tetapi selalu milik field nama.
    const field =
      item.code === 'categoryNameTaken'
        ? 'name'
        : item.attr && FIELDS.has(item.attr)
          ? (item.attr as keyof CategoryFieldErrors)
          : null

    if (field) {
      result[field] ??= message
    } else {
      result.form ??= message
    }
  }

  return Object.keys(result).length > 0
    ? result
    : { form: getMessageByCode(null) }
}
