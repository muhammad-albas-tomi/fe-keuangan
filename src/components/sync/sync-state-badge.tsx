import { cx } from '#/components/ui/cx'

/** Status sinkron satu baris transaksi (`listTransactionsView`). */
export type SyncRowState = 'synced' | 'pending' | 'conflict' | 'rejected'

const BADGES: Record<
  Exclude<SyncRowState, 'synced'>,
  { label: string; className: string }
> = {
  pending: {
    label: 'Belum tersinkron',
    className: 'bg-surface-muted text-ink-muted',
  },
  conflict: { label: 'Bentrok', className: 'bg-warn-soft text-warn-ink' },
  rejected: { label: 'Ditolak', className: 'bg-danger-soft text-danger' },
}

/** Lencana per baris; baris yang sudah tersinkron tidak diberi lencana. */
export function SyncStateBadge({ state }: { state: SyncRowState }) {
  if (state === 'synced') return null

  const { label, className } = BADGES[state]

  return (
    <span
      className={cx(
        'inline-flex items-center rounded-full px-3 py-0.5 text-xs font-medium',
        className,
      )}
      data-sync-state={state}
    >
      {label}
    </span>
  )
}
