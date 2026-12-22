import { NETWORK_ERROR_MESSAGE } from '#/lib/auth'
import { ApiError, getMessageByCode } from '#/lib/errors/api-error'
import { getErrorItemMessage } from '#/lib/errors/map'
import type { RecurringRuleInput } from '#/types/api/recurring'

export type RecurringField = keyof RecurringRuleInput

export type RecurringFormErrors = Partial<
  Record<RecurringField | 'form', string>
>

// Record (bukan daftar) agar field baru di `RecurringRuleInput` wajib dipetakan.
const FIELDS: Record<RecurringField, true> = {
  name: true,
  type: true,
  accountId: true,
  categoryId: true,
  amount: true,
  note: true,
  frequency: true,
  dayOfWeek: true,
  dayOfMonth: true,
  startOn: true,
}

function isRecurringField(attr: string | null): attr is RecurringField {
  return attr !== null && Object.hasOwn(FIELDS, attr)
}

/**
 * Memetakan error API aturan berulang ke pesan per field (`attr`), mis.
 * `scheduleFieldInvalid` ke `dayOfWeek`/`dayOfMonth`, `startOnInPast` ke
 * `startOn`, `recurringTypeImmutable` ke `type`. Tanpa `attr` atau `attr` di
 * luar form (`recurringLimitReached`, 404, `paused`) jadi pesan form.
 */
export function mapRecurringError(error: unknown): RecurringFormErrors {
  if (!(error instanceof ApiError)) {
    return { form: getMessageByCode(null) }
  }

  if (error.isNetworkError()) return { form: NETWORK_ERROR_MESSAGE }

  const result: RecurringFormErrors = {}

  for (const item of error.errors) {
    const message = getErrorItemMessage(item, item.detail ?? undefined)
    const key = isRecurringField(item.attr) ? item.attr : 'form'

    result[key] ??= message
  }

  return Object.keys(result).length > 0
    ? result
    : { form: getMessageByCode(null) }
}
