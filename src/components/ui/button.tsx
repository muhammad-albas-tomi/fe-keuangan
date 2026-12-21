import type { ComponentProps } from 'react'

import { cx, focusRing } from './cx'

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger'

export interface ButtonProps extends ComponentProps<'button'> {
  variant?: ButtonVariant
  fullWidth?: boolean
  /** Menonaktifkan tombol dan menandai `aria-busy` selama aksi berjalan. */
  loading?: boolean
  /** Teks pengganti saat `loading`; default tetap `children`. */
  loadingText?: string
}

const VARIANT_CLASS: Record<ButtonVariant, string> = {
  primary: 'bg-teal-700 text-white hover:bg-teal-800',
  secondary:
    'border border-slate-300 bg-white text-slate-900 hover:bg-slate-50',
  ghost: 'bg-transparent text-teal-800 hover:bg-teal-50',
  danger: 'bg-red-600 text-white hover:bg-red-700',
}

export function Button({
  variant = 'primary',
  fullWidth = false,
  loading = false,
  loadingText,
  disabled,
  type = 'button',
  className,
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      {...props}
      aria-busy={loading || undefined}
      className={cx(
        'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50',
        focusRing,
        VARIANT_CLASS[variant],
        fullWidth && 'w-full',
        className,
      )}
      disabled={disabled || loading}
      type={type}
    >
      {loading && loadingText ? loadingText : children}
    </button>
  )
}
