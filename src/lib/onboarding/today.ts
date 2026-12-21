import { toLocalDate } from '#/shared/budget-engine/budget-engine'
import type { LocalDate } from '#/shared/budget-engine/budget-engine'

/** Tanggal hari ini menurut zona waktu pengguna (BR-7). */
export function todayIn(timeZone: string, now: Date = new Date()): LocalDate {
  return toLocalDate({ instant: now.toISOString(), timeZone })
}
