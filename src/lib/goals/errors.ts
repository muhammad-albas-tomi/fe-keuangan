import { NETWORK_ERROR_MESSAGE } from '#/lib/auth'
import { ApiError, getMessageByCode } from '#/lib/errors/api-error'
import { getErrorItemMessage } from '#/lib/errors/map'

export type GoalField =
  'name' | 'targetAmount' | 'savedAmount' | 'deadline' | 'type'

export type GoalFormErrors = Partial<Record<GoalField | 'form', string>>

const FIELDS = new Set<string>([
  'name',
  'targetAmount',
  'savedAmount',
  'deadline',
  'type',
])

/**
 * Memetakan error API target ke pesan per field. `goalUnrealistic` datang
 * dengan `attr: targetAmount` dan `meta.maxRealistic` (jumlah maksimum dari
 * server, sumber utama); `goalLimitReached` dan sisanya jadi pesan form.
 */
export function mapGoalError(error: unknown): GoalFormErrors {
  if (!(error instanceof ApiError)) {
    return { form: getMessageByCode(null) }
  }

  if (error.isNetworkError()) return { form: NETWORK_ERROR_MESSAGE }

  const result: GoalFormErrors = {}

  for (const item of error.errors) {
    const message = getErrorItemMessage(item, item.detail ?? undefined)
    const key =
      item.attr && FIELDS.has(item.attr) ? (item.attr as GoalField) : 'form'

    result[key] ??= message
  }

  return Object.keys(result).length > 0
    ? result
    : { form: getMessageByCode(null) }
}
