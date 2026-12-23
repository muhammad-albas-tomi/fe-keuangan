import { cx, focusRing } from '#/components/ui/cx'

// Tautan teks kecil di kepala kartu Beranda ("Kelola", "Lihat riwayat"):
// margin negatif menjaga tinggi kepala sementara area ketuk tetap ≥ 44px.
export const cardHeaderLinkClass = cx(
  '-my-2 -mr-2 inline-flex min-h-11 shrink-0 items-center rounded-full px-2 text-sm font-medium text-brand underline-offset-4 hover:underline',
  focusRing,
)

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
