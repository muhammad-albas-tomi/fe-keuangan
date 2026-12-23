import type { TestNotificationDto } from '#/types/api/notifications'

export type TestResultMessage = { ok: boolean; text: string }

/** Hasil `POST /me/notifications/test` dalam kalimat biasa. */
export function describeTestResult({
  sent,
  removed,
  failed,
}: TestNotificationDto): TestResultMessage {
  const notes: string[] = []

  if (failed > 0) {
    notes.push(`${failed} perangkat belum bisa dihubungi.`)
  }

  if (removed > 0) {
    notes.push(
      `${removed} perangkat lama sudah tidak aktif, jadi dilepas dari akunmu.`,
    )
  }

  if (sent === 0) {
    return {
      ok: false,
      text: [
        'Notifikasi uji belum sampai ke perangkat mana pun.',
        ...notes,
        'Coba matikan lalu aktifkan lagi notifikasi di perangkat ini.',
      ].join(' '),
    }
  }

  const head =
    sent === 1
      ? 'Notifikasi uji terkirim. Seharusnya muncul sebentar lagi.'
      : `Notifikasi uji terkirim ke ${sent} perangkat. Seharusnya muncul sebentar lagi.`

  return { ok: true, text: [head, ...notes].join(' ') }
}
