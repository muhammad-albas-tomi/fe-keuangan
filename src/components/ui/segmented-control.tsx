import { useId } from 'react'
import type { ReactNode } from 'react'

import { cx } from './cx'

export interface SegmentedOption<T extends string> {
  value: T
  label: ReactNode
  disabled?: boolean
}

export interface SegmentedControlProps<T extends string> {
  /** Label grup; menjadi nama aksesibel `radiogroup`. */
  label: ReactNode
  /** Sembunyikan label secara visual (tetap dibaca pembaca layar). */
  hideLabel?: boolean
  options: ReadonlyArray<SegmentedOption<T>>
  value: T
  onChange: (value: T) => void
  name?: string
  disabled?: boolean
}

// Dibangun dari <input type="radio"> native: panah kiri/kanan, Tab satu
// kali ke grup, dan pengumuman "terpilih" didapat gratis dari peramban.
export function SegmentedControl<T extends string>({
  label,
  hideLabel = false,
  options,
  value,
  onChange,
  name,
  disabled = false,
}: SegmentedControlProps<T>) {
  const generatedId = useId()
  const labelId = `${generatedId}-label`
  const groupName = name ?? generatedId

  return (
    <div className="flex flex-col gap-1">
      <span
        className={cx(
          'text-sm font-medium text-slate-700',
          hideLabel && 'sr-only',
        )}
        id={labelId}
      >
        {label}
      </span>
      <div
        aria-labelledby={labelId}
        className="flex rounded-lg bg-slate-100 p-1"
        role="radiogroup"
      >
        {options.map((option) => (
          <label
            className={cx(
              'flex min-h-10 flex-1 cursor-pointer items-center justify-center rounded-md px-3 text-sm font-medium text-slate-600 transition-colors',
              'has-checked:bg-white has-checked:text-slate-900 has-checked:shadow-sm',
              'has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-teal-700',
              'has-disabled:cursor-not-allowed has-disabled:opacity-50',
            )}
            key={option.value}
          >
            <input
              checked={option.value === value}
              className="sr-only"
              disabled={disabled || option.disabled}
              name={groupName}
              type="radio"
              value={option.value}
              onChange={() => onChange(option.value)}
            />
            {option.label}
          </label>
        ))}
      </div>
    </div>
  )
}
