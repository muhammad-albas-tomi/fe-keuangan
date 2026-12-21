import { useId } from 'react'
import type { ReactNode } from 'react'

import { cx } from './cx'

export interface ChoiceGroupProps {
  /** Label grup; menjadi nama aksesibel `radiogroup`. */
  label: ReactNode
  /** Pesan error; mengaktifkan `aria-invalid` dan dibacakan pembaca layar. */
  error?: ReactNode
  /** Nama radio bersama; otomatis bila tidak diisi. */
  children: (name: string) => ReactNode
  className?: string
}

/**
 * Grup pilihan tunggal berupa chip yang membungkus ke baris berikutnya.
 * Dibangun dari `<input type="radio">` native (lihat `ChoiceChip`): panah
 * berpindah pilihan dan Tab masuk ke grup satu kali.
 */
export function ChoiceGroup({
  label,
  error,
  children,
  className,
}: ChoiceGroupProps) {
  const generatedId = useId()
  const labelId = `${generatedId}-label`
  const errorId = `${generatedId}-error`
  const hasError = error !== undefined && error !== null && error !== false

  return (
    <div className={cx('flex flex-col gap-2', className)}>
      <span className="text-sm font-medium text-ink" id={labelId}>
        {label}
      </span>
      <div
        aria-describedby={hasError ? errorId : undefined}
        aria-invalid={hasError ? true : undefined}
        aria-labelledby={labelId}
        className="flex flex-wrap gap-2"
        role="radiogroup"
      >
        {children(generatedId)}
      </div>
      {hasError ? (
        <p className="text-sm text-danger" id={errorId} role="alert">
          {error}
        </p>
      ) : null}
    </div>
  )
}

export interface ChoiceChipProps {
  /** Nama radio dari `ChoiceGroup`. */
  name: string
  value: string
  checked: boolean
  onSelect: (value: string) => void
  disabled?: boolean
  children: ReactNode
}

/** Satu chip pilihan: pill putih bertepi, hijau tua saat terpilih. */
export function ChoiceChip({
  name,
  value,
  checked,
  onSelect,
  disabled = false,
  children,
}: ChoiceChipProps) {
  return (
    <label
      className={cx(
        'inline-flex min-h-11 cursor-pointer touch-manipulation items-center gap-2 rounded-full border border-line-strong bg-surface px-4 text-sm font-medium text-ink transition-colors select-none',
        'hover:bg-surface-muted has-checked:border-brand has-checked:bg-brand has-checked:text-brand-ink',
        'has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand',
        'has-disabled:cursor-not-allowed has-disabled:opacity-50',
      )}
    >
      <input
        checked={checked}
        className="sr-only"
        disabled={disabled}
        name={name}
        type="radio"
        value={value}
        onChange={() => onSelect(value)}
      />
      {children}
    </label>
  )
}
