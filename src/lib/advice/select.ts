import type { AdviceDto } from '#/types/api/advice'
import type { LocalDate } from '#/types/api/transaction'

/** Paling banyak dua saran per hari lokal (kontrak §4.1). */
export const MAX_ADVICE_PER_DAY = 2

/**
 * Saran yang tampil di Beranda: hanya `shownOn` = hari ini menurut zona
 * pengguna (saran kemarin yang masih ada di cache tidak tampil lewat tengah
 * malam), urutan server (terbaru dulu), paling banyak dua.
 */
export function selectTodayAdvice(
  advice: readonly AdviceDto[],
  today: LocalDate,
): AdviceDto[] {
  return advice
    .filter((item) => item.shownOn === today)
    .slice(0, MAX_ADVICE_PER_DAY)
}
