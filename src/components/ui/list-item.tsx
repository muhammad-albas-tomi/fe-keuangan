import type { ReactNode } from 'react'

import { cardClass, cx } from './cx'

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

/**
 * Pembungkus daftar: kartu putih membulat yang memotong isinya, baris
 * dipisah garis tipis. Isi dengan `ListItem`.
 */
export function ListGroup({
  className,
  children,
}: {
  className?: string
  children: ReactNode
}) {
  return (
    <ul className={cx(cardClass, 'overflow-hidden', className)}>{children}</ul>
  )
}

/** Satu baris daftar (`<li>`). Bungkus dengan `ListGroup`. */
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
        <span className="flex shrink-0 items-center text-ink-muted">
          {leading}
        </span>
      ) : null}
      <span className="flex min-w-0 flex-1 flex-col text-left">
        <span className="truncate text-base font-medium text-ink">{title}</span>
        {subtitle ? (
          <span className="truncate text-sm text-ink-muted">{subtitle}</span>
        ) : null}
      </span>
      {trailing ? (
        <span className="shrink-0 text-right text-sm text-ink tabular-nums">
          {trailing}
        </span>
      ) : null}
    </>
  )

  const rowClass = 'flex min-h-16 w-full items-center gap-3 px-5 py-3'

  return (
    <li className={cx('border-b border-line last:border-b-0', className)}>
      {onClick ? (
        // Cincin fokus ke dalam: kartu pembungkus memotong apa pun di luarnya.
        <button
          className={cx(
            rowClass,
            'hover:bg-canvas focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand disabled:opacity-50',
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
