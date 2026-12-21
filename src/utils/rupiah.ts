// Nominal rupiah selalu integer (D-13). Formatter dibuat sekali di modul
// karena konstruksi Intl.NumberFormat relatif mahal.
const thousandsFormatter = new Intl.NumberFormat('id-ID', {
  maximumFractionDigits: 0,
})

const rupiahFormatter = new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
})

/** `15000` → `"15.000"` (pemisah ribuan id-ID, tanpa simbol). */
export function formatThousands(value: number): string {
  return thousandsFormatter.format(value)
}

/**
 * `15000` → `"Rp 15.000"`, `-15000` → `"-Rp 15.000"`.
 * Spasi setelah `Rp` adalah U+00A0 (no-break space) bawaan Intl.
 */
export function formatRupiah(value: number): string {
  return rupiahFormatter.format(value)
}

export type RupiahParseResult =
  | { ok: true; value: number | null }
  | { ok: false; reason: 'invalid' | 'tooLarge' }

/**
 * Mengurai teks isian nominal menjadi integer rupiah.
 *
 * - Kosong (atau hanya spasi/`Rp`) → `{ ok: true, value: null }`.
 * - Titik dianggap pemisah ribuan id-ID dan dibuang; awalan `Rp` dan spasi
 *   diabaikan.
 * - Karakter lain (koma desimal, tanda minus, huruf, `e`) → `invalid`. Koma
 *   tidak dibuang diam-diam agar `15,5` tidak berubah menjadi `155`.
 * - Melebihi `Number.MAX_SAFE_INTEGER` → `tooLarge`.
 */
export function parseRupiahInput(raw: string): RupiahParseResult {
  const digits = raw.replace(/^\s*rp/i, '').replace(/[\s.]/g, '')

  if (digits === '') return { ok: true, value: null }

  if (!/^\d+$/.test(digits)) return { ok: false, reason: 'invalid' }

  const value = Number(digits)

  // Number() membulatkan angka > 2^53 ke nilai tidak aman (≥ 2^53), jadi
  // pemeriksaan ini juga menangkap teks digit yang sangat panjang.
  if (!Number.isSafeInteger(value)) return { ok: false, reason: 'tooLarge' }

  return { ok: true, value }
}
