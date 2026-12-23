import { NETWORK_ERROR_MESSAGE } from '#/lib/auth'
import { ApiError, getMessageByCode } from '#/lib/errors/api-error'
import { getErrorItemMessage } from '#/lib/errors/map'

import type { TransactionsCsvRange } from './api'

export type ExportField = keyof TransactionsCsvRange

export type ExportFormErrors = Partial<Record<ExportField | 'form', string>>

function isExportField(attr: string | null): attr is ExportField {
  return attr === 'from' || attr === 'to'
}

/**
 * Memetakan error unduh CSV ke field rentang: `dateRangeInvalid` datang dengan
 * `attr: to`, validasi tanggal ber-`attr` `from`/`to`. `exportTooLarge` dan
 * sisanya jadi pesan form.
 */
export function mapExportError(error: unknown): ExportFormErrors {
  if (!(error instanceof ApiError)) {
    return { form: getMessageByCode(null) }
  }

  if (error.isNetworkError()) return { form: NETWORK_ERROR_MESSAGE }

  const result: ExportFormErrors = {}

  for (const item of error.errors) {
    const message = getErrorItemMessage(item, item.detail ?? undefined)
    const key = isExportField(item.attr) ? item.attr : 'form'

    result[key] ??= message
  }

  return Object.keys(result).length > 0
    ? result
    : { form: getMessageByCode(null) }
}
