import { cx, focusRing } from '#/components/ui/cx'

// Gaya `Button` untuk tautan (`<a>` tidak boleh dibungkus tombol).
export function linkButtonClass(variant: 'primary' | 'secondary') {
  return cx(
    'inline-flex min-h-12 items-center justify-center rounded-full px-6 text-base font-medium transition-colors',
    focusRing,
    variant === 'primary'
      ? 'bg-brand text-brand-ink hover:bg-brand-hover'
      : 'bg-accent text-accent-ink hover:bg-accent-hover',
  )
}
