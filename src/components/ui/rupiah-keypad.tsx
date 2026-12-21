import { appendRupiahDigits, deleteRupiahDigit } from './rupiah-keys'
import type { RupiahDigitKey } from './rupiah-keys'
import { cx, focusRing } from './cx'

export interface RupiahKeypadProps {
  /** Integer rupiah, atau `null` bila belum ada angka. */
  value: number | null
  onValueChange: (value: number | null) => void
  /** Dipanggil saat angka ditolak karena melewati batas bilangan aman. */
  onReject?: () => void
  disabled?: boolean
  /** Nama aksesibel grup tombol. */
  label?: string
  className?: string
}

// Urutan baris papan telepon; baris terakhir: 000, 0, hapus.
const DIGIT_ROWS: ReadonlyArray<ReadonlyArray<RupiahDigitKey>> = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
]

// Tombol datar: tanpa tepi dan bayangan, hanya teks besar ringan. `touch-
// manipulation` mematikan jeda dan zoom ketuk-ganda agar ketukan beruntun cepat.
const KEY_CLASS = cx(
  'flex min-h-12 touch-manipulation items-center justify-center rounded-control text-3xl font-light text-ink select-none',
  'transition-colors hover:bg-surface-muted active:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-40',
  focusRing,
)

/**
 * Papan angka rupiah di layar (A-24): 1–9, `000`, 0, dan hapus. Menggantikan
 * keyboard OS supaya nominal bisa diisi dengan satu tangan dan tanpa layar
 * yang melompat. Terkendali penuh lewat `value`/`onValueChange`.
 */
export function RupiahKeypad({
  value,
  onValueChange,
  onReject,
  disabled = false,
  label = 'Papan angka',
  className,
}: RupiahKeypadProps) {
  function press(key: RupiahDigitKey) {
    const result = appendRupiahDigits(value, key)

    if (result.ok) onValueChange(result.value)
    else onReject?.()
  }

  function renderDigit(key: RupiahDigitKey) {
    return (
      <button
        className={KEY_CLASS}
        disabled={disabled}
        key={key}
        type="button"
        onClick={() => press(key)}
      >
        {key}
      </button>
    )
  }

  return (
    <div
      aria-label={label}
      className={cx('grid grid-cols-3 gap-1', className)}
      role="group"
    >
      {DIGIT_ROWS.flat().map(renderDigit)}
      {renderDigit('000')}
      {renderDigit('0')}
      <button
        aria-label="Hapus angka terakhir"
        className={KEY_CLASS}
        disabled={disabled || value === null}
        type="button"
        onClick={() => onValueChange(deleteRupiahDigit(value))}
      >
        <svg
          aria-hidden="true"
          className="size-7"
          fill="none"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="1.5"
          viewBox="0 0 24 24"
        >
          <path d="M20 5H9l-6 7 6 7h11a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1Z" />
          <path d="m13 9.5 5 5M18 9.5l-5 5" />
        </svg>
      </button>
    </div>
  )
}
