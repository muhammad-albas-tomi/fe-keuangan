import type { ReactNode } from 'react'

import { cx } from './cx'

export interface BigNumberProps {
  /** Label kecil di atas angka. */
  label?: ReactNode
  /** Angka (sudah diformat) yang menjadi sorotan layar. */
  value: ReactNode
  /** Satuan kecil di sebelah angka, mis. "kcal". */
  unit?: ReactNode
  /** Keterangan kecil di bawah angka. */
  caption?: ReactNode
  className?: string
}

/** Angka besar berbobot ringan dengan satuan dan label kecil. */
export function BigNumber({
  label,
  value,
  unit,
  caption,
  className,
}: BigNumberProps) {
  return (
    <div className={cx('flex flex-col gap-1', className)}>
      {label ? <p className="text-sm text-ink-muted">{label}</p> : null}
      <p className="flex flex-wrap items-baseline gap-x-2">
        <span className="text-4xl font-light tracking-tight text-ink tabular-nums [overflow-wrap:anywhere]">
          {value}
        </span>
        {unit ? <span className="text-sm text-ink-muted">{unit}</span> : null}
      </p>
      {caption ? <p className="text-sm text-ink-muted">{caption}</p> : null}
    </div>
  )
}
