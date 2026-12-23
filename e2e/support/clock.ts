import type { LocalDate } from '#/types/api/transaction'

/**
 * Zona waktu pengguna uji flow: zona ber-offset tetap (tanpa DST) yang jam
 * lokalnya sekarang 13.xx. Endpoint API memakai jam nyata, jadi inilah cara
 * agar tes yang dijalankan jam berapa pun jauh dari tengah malam, jendela
 * tagihan (08–12), slot saran sore (18), dan ringkasan malam (20).
 */
const OFFSET_HOURS = ((13 - new Date().getUTCHours() + 36) % 24) - 12

function zoneName(offset: number) {
  if (offset === 7) return 'Asia/Jakarta'
  if (offset === 0) return 'Etc/GMT'

  // Tanda nama `Etc/GMT±n` terbalik dari offset ISO.
  return `Etc/GMT${offset > 0 ? '-' : '+'}${Math.abs(offset)}`
}

export const QA_TIME_ZONE = zoneName(OFFSET_HOURS)

const ISO_OFFSET = `${OFFSET_HOURS < 0 ? '-' : '+'}${String(
  Math.abs(OFFSET_HOURS),
).padStart(2, '0')}:00`

/** Tanggal lokal `YYYY-MM-DD` di `QA_TIME_ZONE`, digeser `days` hari dari hari ini. */
export function qaDate(days = 0): LocalDate {
  return new Date(Date.now() + OFFSET_HOURS * 3_600_000 + days * 86_400_000)
    .toISOString()
    .slice(0, 10)
}

/** ISO 8601 ber-offset untuk jam dinding `HH:MM` pada hari ke-`days` dari hari ini. */
export function qaIso(days: number, time: string) {
  return `${qaDate(days)}T${time}:00${ISO_OFFSET}`
}

/** Instan jam dinding `HH:MM` pengguna uji, untuk `worker.run(now)`. */
export function qaInstant(days: number, time: string) {
  return new Date(qaIso(days, time))
}
