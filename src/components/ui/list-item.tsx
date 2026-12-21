import type { ReactNode } from 'react'

import { cx, focusRing } from './cx'

export interface ListItemProps {
  title: ReactNode
  subtitle?: ReactNode
  /** Ikon/avatar di kiri. */
  leading?: ReactNode
  /** Nilai di kanan, mis. saldo. */
  trailing?: ReactNode
  /** Bila ada, baris menjadi `<button>` yang bisa difokus dan diketuk. */
  onClick?: () => void
  disabled?: boolean
  className?: string
}

/** Satu baris daftar (`<li>`). Bungkus dengan `<ul>`. */
export function ListItem({
  title,
  subtitle,
  leading,
  trailing,
  onClick,
  disabled,
  className,
}: ListItemProps) {
  const content = (
    <>
      {leading ? (
        <span className="flex shrink-0 items-center text-slate-500">
          {leading}
        </span>
      ) : null}
      <span className="flex min-w-0 flex-1 flex-col text-left">
        <span className="truncate font-medium text-slate-900">{title}</span>
        {subtitle ? (
          <span className="truncate text-sm text-slate-500">{subtitle}</span>
        ) : null}
      </span>
      {trailing ? (
        <span className="shrink-0 text-right text-sm text-slate-700 tabular-nums">
          {trailing}
        </span>
      ) : null}
    </>
  )

  const rowClass = 'flex min-h-14 w-full items-center gap-3 px-4 py-2'

  return (
    <li className={cx('border-b border-slate-100 last:border-b-0', className)}>
      {onClick ? (
        <button
          className={cx(
            rowClass,
            'hover:bg-slate-50 disabled:opacity-50',
            focusRing,
          )}
          disabled={disabled}
          type="button"
          onClick={onClick}
        >
          {content}
        </button>
      ) : (
        <div className={rowClass}>{content}</div>
      )}
    </li>
  )
}
