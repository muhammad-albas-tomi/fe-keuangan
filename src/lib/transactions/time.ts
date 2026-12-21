function pad(value: number, length = 2) {
  return String(value).padStart(length, '0')
}

/**
 * Waktu `date` sebagai ISO 8601 ber-offset (`2026-12-21T10:00:00.000+07:00`),
 * format yang diminta kontrak `occurredAt`. Offset bawaan = zona perangkat.
 */
export function toOffsetIso(
  date: Date,
  offsetMinutes = -date.getTimezoneOffset(),
) {
  const local = new Date(date.getTime() + offsetMinutes * 60_000)
  const sign = offsetMinutes < 0 ? '-' : '+'
  const abs = Math.abs(offsetMinutes)

  return `${local.toISOString().slice(0, 23)}${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`
}
