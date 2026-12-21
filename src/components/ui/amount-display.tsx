import { formatThousands } from '#/utils/rupiah'

import { cx } from './cx'

export interface AmountDisplayProps {
  /** Integer rupiah, atau `null` bila belum ada angka (tampil "0"). */
  value: number | null
  /** Nama aksesibel angka (dibacakan, tidak tampil). */
  label?: string
  /** Pesan error; dibacakan pembaca layar. */
  error?: string
  className?: string
}

// Angka panjang mengecil agar tidak meluber di layar 360px.
function sizeClass(length: number) {
  if (length <= 8) return 'text-6xl'
  if (length <= 11) return 'text-5xl'
  if (length <= 14) return 'text-4xl'

  return 'text-3xl'
}

/**
 * Tampilan nominal besar di tengah untuk layar berpapan angka: "Rp" kecil,
 * angka ringan di sebelahnya. Pembaruan dibacakan sopan (`role="status"`)
 * karena tidak ada kolom isian yang bisa dibaca ulang.
 */
export function AmountDisplay({
  value,
  label = 'Nominal',
  error,
  className,
}: AmountDisplayProps) {
  const text = value === null ? '0' : formatThousands(value)

  return (
    <div className={cx('flex flex-col items-center gap-1', className)}>
      <p
        className="flex flex-wrap items-baseline justify-center gap-x-2"
        role="status"
      >
        <span className="sr-only">{label}: </span>
        <span className="text-xl text-ink-muted">Rp</span>{' '}
        <span
          className={cx(
            'font-light tracking-tight tabular-nums [overflow-wrap:anywhere]',
            sizeClass(text.length),
            value === null ? 'text-ink-muted' : 'text-ink',
          )}
        >
          {text}
        </span>
      </p>
      {error ? (
        <p className="text-sm text-danger" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  )
}
