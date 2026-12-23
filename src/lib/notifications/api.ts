import { api } from '#/lib/axios'
import type {
  NotificationSettings,
  PushConfigDto,
  PushSubscriptionDto,
  PushSubscriptionInput,
  PushUnsubscribeInput,
  TestNotificationDto,
} from '#/types/api/notifications'
import type { Response } from '#/types/response'

/** `GET /push/config` (#30). `vapidPublicKey: null` = Web Push belum aktif di server. */
export async function fetchPushConfig() {
  const response = await api.get<Response<PushConfigDto>>('/push/config')

  return response.data.data
}

/** `GET /me/notification-settings` (#31): bawaan server bila belum pernah diubah. */
export async function fetchNotificationSettings() {
  const response = await api.get<Response<NotificationSettings>>(
    '/me/notification-settings',
  )

  return response.data.data
}

/**
 * `PUT /me/notification-settings` (#32). Body selalu lima field lengkap dan
 * hanya itu: field tambahan dari pemanggil ditolak server (`whitelistValidation`).
 */
export async function updateNotificationSettings(
  settings: NotificationSettings,
) {
  const body: NotificationSettings = {
    limit80: settings.limit80,
    limit100: settings.limit100,
    dailySummary: settings.dailySummary,
    summaryHour: settings.summaryHour,
    billReminder: settings.billReminder,
  }
  const response = await api.put<Response<NotificationSettings>>(
    '/me/notification-settings',
    body,
  )

  return response.data.data
}

/**
 * `POST /me/push-subscriptions` (#33): 201 baru, 200 bila endpoint sudah ada.
 * Hanya field kontrak yang dikirim, jadi aman diberi turunan
 * `PushSubscription.toJSON()` (yang juga memuat `expirationTime`).
 */
export async function registerPushSubscription(input: PushSubscriptionInput) {
  const body: PushSubscriptionInput = {
    endpoint: input.endpoint,
    keys: { p256dh: input.keys.p256dh, auth: input.keys.auth },
    userAgent: input.userAgent,
  }
  const response = await api.post<Response<PushSubscriptionDto>>(
    '/me/push-subscriptions',
    body,
  )

  return response.data.data
}

/**
 * `DELETE /me/push-subscriptions` (#34) dengan body `{endpoint}`; 204 dan
 * idempoten. Bisa dipanggil di luar komponen (mis. saat keluar akun).
 */
export async function unregisterPushSubscription(endpoint: string) {
  const data: PushUnsubscribeInput = { endpoint }

  await api.delete('/me/push-subscriptions', { data })
}

/** `POST /me/notifications/test` (#35): satu notifikasi uji ke semua langganan. */
export async function sendTestNotification() {
  const response = await api.post<Response<TestNotificationDto>>(
    '/me/notifications/test',
  )

  return response.data.data
}
