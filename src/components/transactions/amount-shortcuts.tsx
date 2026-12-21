import { cx, focusRing } from '#/components/ui/cx'
import { formatRupiah, formatThousands } from '#/utils/rupiah'

export const DEFAULT_SHORTCUT_AMOUNTS: ReadonlyArray<number> = [
  5000, 10000, 20000, 50000,
]

export interface AmountShortcutsProps {
  /** Nominal saat ini; pintasan yang sama ditandai terpilih. */
  value: number | null
  /** Mengisi nominal dengan angka pintasan (menimpa, bukan menambah). */
  onSelect: (amount: number) => void
  amounts?: ReadonlyArray<number>
  disabled?: boolean
  className?: string
}

/** `5000` → `5rb`, `2000000` → `2jt`, selain kelipatan itu → `7.500`. */
export function shortcutLabel(amount: number): string {
  if (amount % 1_000_000 === 0) return `${amount / 1_000_000}jt`

  if (amount % 1000 === 0) return `${amount / 1000}rb`

  return formatThousands(amount)
}

/** Chip lime pintasan nominal yang sering dipakai: 5rb, 10rb, 20rb, 50rb. */
export function AmountShortcuts({
  value,
  onSelect,
  amounts = DEFAULT_SHORTCUT_AMOUNTS,
  disabled = false,
  className,
}: AmountShortcutsProps) {
  return (
    <div
      aria-label="Pintasan nominal"
      className={cx('flex flex-wrap justify-center gap-2', className)}
      role="group"
    >
      {amounts.map((amount) => (
        <button
          aria-label={`${shortcutLabel(amount)} (${formatRupiah(amount)})`}
          aria-pressed={value === amount}
          className={cx(
            'inline-flex min-h-11 min-w-16 touch-manipulation items-center justify-center rounded-full bg-accent px-4 text-sm font-medium text-accent-ink transition-colors select-none',
            'hover:bg-accent-hover aria-pressed:bg-brand aria-pressed:text-brand-ink disabled:cursor-not-allowed disabled:opacity-50',
            focusRing,
          )}
          disabled={disabled}
          key={amount}
          type="button"
          onClick={() => onSelect(amount)}
        >
          {shortcutLabel(amount)}
        </button>
      ))}
    </div>
  )
}
