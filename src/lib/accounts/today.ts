import { toLocalDate } from '#/shared/budget-engine/budget-engine'
import type { LocalDate } from '#/shared/budget-engine/budget-engine'

/** Zona waktu sesi, atau zona perangkat bila profil belum ada. */
export function resolveTimeZone(sessionTimeZone: string | undefined) {
  return sessionTimeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone
}

/** Tanggal lokal di zona waktu IANA `timeZone` pada instan `now` (D-06). */
export function localDateIn(timeZone: string, now: Date): LocalDate {
  return toLocalDate({ instant: now.toISOString(), timeZone })
}
