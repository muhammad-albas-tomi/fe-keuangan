import { useId } from 'react'
import type { ReactNode } from 'react'

import { cx, focusRing } from './cx'

/** Props bersama kontrol isian berlabel (TextField, Select, RupiahInput). */
export interface FieldProps {
  /** Label terlihat; wajib agar kontrol punya nama aksesibel. */
  label: ReactNode
  /** Teks bantuan di bawah kontrol. */
  hint?: ReactNode
  /** Pesan error; mengaktifkan `aria-invalid` dan dibacakan pembaca layar. */
  error?: ReactNode
}

export interface FieldControlProps {
  id: string
  'aria-describedby'?: string
  'aria-invalid'?: true
}

/** Kelas dasar kotak isian; `invalid` mengganti warna bingkai. */
export function controlClass(invalid: boolean, className?: string) {
  return cx(
    'min-h-12 w-full rounded-control border bg-surface px-4 text-base text-ink placeholder:text-ink-muted [&:is(input):read-only]:bg-surface-muted disabled:bg-surface-muted disabled:text-ink-muted',
    focusRing,
    invalid ? 'border-danger' : 'border-line-strong',
    className,
  )
}

interface FieldShellProps extends FieldProps {
  id?: string
  /** Deskripsi tambahan milik pemanggil (`aria-describedby` dari props). */
  describedBy?: string
  children: (control: FieldControlProps) => ReactNode
}

/**
 * Membungkus satu kontrol dengan `<label htmlFor>`, hint, dan error yang
 * ditautkan lewat `aria-describedby`.
 */
export function FieldShell({
  id,
  label,
  hint,
  error,
  describedBy,
  children,
}: FieldShellProps) {
  const generatedId = useId()
  const controlId = id ?? generatedId
  const hintId = `${controlId}-hint`
  const errorId = `${controlId}-error`
  const hasError = error !== undefined && error !== null && error !== false

  const ariaDescribedBy =
    [describedBy, hint ? hintId : null, hasError ? errorId : null]
      .filter(Boolean)
      .join(' ') || undefined

  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-sm font-medium text-ink" htmlFor={controlId}>
        {label}
      </label>
      {children({
        id: controlId,
        'aria-describedby': ariaDescribedBy,
        'aria-invalid': hasError ? true : undefined,
      })}
      {hint ? (
        <p className="text-xs text-ink-muted" id={hintId}>
          {hint}
        </p>
      ) : null}
      {hasError ? (
        <p className="text-sm text-danger" id={errorId} role="alert">
          {error}
        </p>
      ) : null}
    </div>
  )
}
