import type { ComponentProps } from 'react'

import { cx, focusRing } from './cx'

export type ButtonVariant =
  'primary' | 'secondary' | 'outline' | 'ghost' | 'danger'

export interface ButtonProps extends ComponentProps<'button'> {
  variant?: ButtonVariant
  fullWidth?: boolean
  /** Menonaktifkan tombol dan menandai `aria-busy` selama aksi berjalan. */
  loading?: boolean
  /** Teks pengganti saat `loading`; default tetap `children`. */
  loadingText?: string
}

// primary: hijau tua; secondary: lime; outline: tepi tipis untuk aksi
// netral (batal, keluar); ghost: tanpa latar; danger: aksi merusak.
const VARIANT_CLASS: Record<ButtonVariant, string> = {
  primary: 'bg-brand text-brand-ink hover:bg-brand-hover',
  secondary: 'bg-accent text-accent-ink hover:bg-accent-hover',
  outline:
    'border border-line-strong bg-transparent text-ink hover:bg-surface-muted',
  ghost: 'bg-transparent text-brand hover:bg-surface-muted',
  danger: 'bg-danger text-danger-ink hover:bg-danger-hover',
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
        'inline-flex min-h-12 items-center justify-center gap-2 rounded-full px-6 text-base font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50',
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
