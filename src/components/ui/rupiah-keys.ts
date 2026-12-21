import { parseRupiahInput } from '#/utils/rupiah'
import type { RupiahParseResult } from '#/utils/rupiah'

export type RupiahDigitKey =
  '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '000'

export type RupiahKeyResult =
  { ok: true; value: number | null } | { ok: false; reason: 'tooLarge' }

/**
 * Menambahkan angka di ujung kanan nominal. `0`/`000` pada nominal kosong
 * tidak mengubah apa pun (tanpa nol di depan). Hasil di atas
 * `Number.MAX_SAFE_INTEGER` ditolak, nominal lama tetap dipakai pemanggil.
 */
export function appendRupiahDigits(
  value: number | null,
  digits: RupiahDigitKey,
): RupiahKeyResult {
  const result: RupiahParseResult = parseRupiahInput(
    `${value === null ? '' : String(value)}${digits}`,
  )

  // Teks hanya berisi angka, jadi satu-satunya penolakan adalah `tooLarge`.
  if (!result.ok) return { ok: false, reason: 'tooLarge' }

  return { ok: true, value: result.value === 0 ? null : result.value }
}

/** Menghapus satu angka terakhir; nominal 0 dinyatakan sebagai `null`. */
export function deleteRupiahDigit(value: number | null): number | null {
  if (value === null) return null

  return Math.floor(value / 10) || null
}
