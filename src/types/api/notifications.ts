// Kontrak §2 sprint4 (F10, K-S4-2, K-S4-3). Jangan ubah tanpa mengubah kontrak BE.

// GET/PUT /me/notification-settings. PUT wajib membawa semua field.
// Default server: semua true, `summaryHour` 20.
export type NotificationSettings = {
  // Peringatan saat pemakaian hari ini ≥ 80% batas.
  limit80: boolean
  // Peringatan saat pemakaian hari ini > 100% batas.
  limit100: boolean
  // Ringkasan malam.
  dailySummary: boolean
  // 0..23, jam lokal pengguna.
  summaryHour: number
  // Pengingat tagihan tetap ≤ 2 hari.
  billReminder: boolean
}

// GET /push/config. `null` = Web Push belum dikonfigurasi di server.
export type PushConfigDto = {
  vapidPublicKey: string | null
}

// POST /me/push-subscriptions. `endpoint` dan `keys` dari
// `PushSubscription.toJSON()`; host endpoint dibatasi server
// (`pushEndpointNotAllowed`).
export type PushSubscriptionInput = {
  endpoint: string // https, ≤ 2048
  keys: {
    p256dh: string // base64url
    auth: string // base64url
  }
  userAgent?: string | null // ≤ 255, di-trim
}

export type PushSubscriptionDto = {
  id: string
  endpoint: string
  userAgent: string | null
  createdAt: string
}

// DELETE /me/push-subscriptions (204, idempoten).
export type PushUnsubscribeInput = {
  endpoint: string
}

// POST /me/notifications/test: hasil kirim ke semua langganan pengguna.
export type TestNotificationDto = {
  sent: number
  // Langganan yang dihapus karena layanan push membalas 404/410.
  removed: number
  failed: number
}

export type PushPayloadKind =
  'limit80' | 'limit100' | 'dailySummary' | 'billReminder' | 'test'

// Muatan Web Push server → service worker (§2.1), dibaca
// `public/push-handler.js`.
export type PushPayload = {
  kind: PushPayloadKind
  title: string
  body: string
  // Path aplikasi yang dibuka saat diketuk, selalu diawali '/'.
  url: string
  // Satu notifikasi per tag (menggantikan yang lama), mis. 'limit-2026-12-22'.
  tag: string
}
