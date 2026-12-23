import { NETWORK_ERROR_MESSAGE } from '#/lib/auth'
import { ApiError, getMessageByCode } from '#/lib/errors/api-error'
import { getErrorItemMessage } from '#/lib/errors/map'
import type { NotificationSettings } from '#/types/api/notifications'

export type NotificationField = keyof NotificationSettings

export type NotificationFormErrors = Partial<
  Record<NotificationField | 'form', string>
>

// Record (bukan daftar) agar field baru di `NotificationSettings` wajib dipetakan.
const FIELDS: Record<NotificationField, true> = {
  limit80: true,
  limit100: true,
  dailySummary: true,
  summaryHour: true,
  billReminder: true,
}

function isNotificationField(attr: string | null): attr is NotificationField {
  return attr !== null && Object.hasOwn(FIELDS, attr)
}

/**
 * Memetakan error Profil > Notifikasi ke pesan per field pengaturan (validasi
 * `PUT /me/notification-settings`). Error langganan dan notifikasi uji
 * (`pushEndpointNotAllowed` ber-`attr: endpoint`, `pushNotConfigured`,
 * `noPushSubscription`) jadi pesan form.
 */
export function mapNotificationError(error: unknown): NotificationFormErrors {
  if (!(error instanceof ApiError)) {
    return { form: getMessageByCode(null) }
  }

  if (error.isNetworkError()) return { form: NETWORK_ERROR_MESSAGE }

  const result: NotificationFormErrors = {}

  for (const item of error.errors) {
    const message = getErrorItemMessage(item, item.detail ?? undefined)
    const key = isNotificationField(item.attr) ? item.attr : 'form'

    result[key] ??= message
  }

  return Object.keys(result).length > 0
    ? result
    : { form: getMessageByCode(null) }
}
