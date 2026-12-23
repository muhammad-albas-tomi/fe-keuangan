import { Link } from '@tanstack/react-router'
import { useId, useMemo } from 'react'

import { SyncStateBadge } from '#/components/sync/sync-state-badge'
import { Button, ListGroup, ListItem } from '#/components/ui'
import { cardClass, cx } from '#/components/ui/cx'
import { useAccounts } from '#/lib/accounts/queries'
import { useCategories } from '#/lib/categories/queries'
import { useTransactionsView } from '#/lib/transactions/queries'
import type { TransactionRow } from '#/lib/transactions/view'
import {
  dayLabel,
  groupByDay,
  rowSubtitle,
  rowTitle,
} from '#/routes/(authenticated)/transactions/-components/history-values'
import type { LocalDate } from '#/types/api/transaction'
import { formatRupiah } from '#/utils/rupiah'

import { cardHeaderLinkClass } from './link-button'

/** Banyaknya transaksi terakhir di Beranda. */
const RECENT_TRANSACTION_COUNT = 5

/**
 * Lima transaksi terakhir dari cermin lokal + antrean (tampil offline dan
 * berubah seketika setelah mencatat), dengan urutan, pengelompokan per hari,
 * dan isi baris yang sama dengan Riwayat. Baris tidak bisa dibuka di sini;
 * mengubah atau menyelesaikan catatan bentrok lewat Riwayat.
 */
export function RecentTransactions({ today }: { today: LocalDate }) {
  const titleId = useId()
  const query = useTransactionsView()
  const accounts = useAccounts().data?.accounts
  const categories = useCategories().data?.categories
  const accountNames = useMemo(
    () => new Map(accounts?.map(({ id, name }) => [id, name] as const)),
    [accounts],
  )
  const categoryNames = useMemo(
    () => new Map(categories?.map(({ id, name }) => [id, name] as const)),
    [categories],
  )
  const groups = useMemo(
    () => groupByDay(query.data?.slice(0, RECENT_TRANSACTION_COUNT) ?? []),
    [query.data],
  )

  // Data perangkat terbaca dalam sekejap: tanpa kerangka agar tidak berkedip.
  if (query.isPending) return null

  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-base font-medium text-ink" id={titleId}>
          Transaksi terakhir
        </h2>
        <Link className={cardHeaderLinkClass} to="/transactions">
          Lihat riwayat
        </Link>
      </div>

      {query.isError ? (
        <div
          className={cx(cardClass, 'flex flex-col items-start gap-3 p-6')}
          role="alert"
        >
          <p className="text-sm text-ink">
            Transaksi terakhir belum terbaca dari perangkat.
          </p>
          <Button variant="outline" onClick={() => void query.refetch()}>
            Coba lagi
          </Button>
        </div>
      ) : groups.length === 0 ? (
        <p className={cx(cardClass, 'p-6 text-sm text-ink-muted')}>
          Belum ada transaksi. Catat yang pertama lewat tombol Catat.
        </p>
      ) : (
        groups.map((group) => (
          <div className="flex flex-col gap-2" key={group.date}>
            <h3 className="text-sm font-medium text-ink-muted">
              {dayLabel(group.date, today)}
            </h3>
            <ListGroup>
              {group.rows.map((row) => (
                <RecentRow
                  accountNames={accountNames}
                  categoryNames={categoryNames}
                  key={row.id}
                  row={row}
                />
              ))}
            </ListGroup>
          </div>
        ))
      )}
    </section>
  )
}

/** Tampilan baris Riwayat (`TransactionRowItem`) tanpa aksi. */
function RecentRow({
  row,
  accountNames,
  categoryNames,
}: {
  row: TransactionRow
  accountNames: ReadonlyMap<string, string>
  categoryNames: ReadonlyMap<string, string>
}) {
  const gone = row.deletedAt !== null
  const sign = row.type === 'income' ? '+' : row.type === 'expense' ? '-' : ''

  return (
    <ListItem
      subtitle={rowSubtitle(row, accountNames)}
      title={
        <span className={cx(gone && 'text-ink-muted line-through')}>
          {rowTitle(row, categoryNames)}
        </span>
      }
      trailing={
        <span className="flex flex-col items-end gap-1">
          <span
            className={cx(
              'font-medium',
              row.type === 'income' ? 'text-brand' : 'text-ink',
            )}
          >
            {sign}
            {formatRupiah(row.amount)}
          </span>
          <SyncStateBadge state={row.syncState} />
        </span>
      }
    />
  )
}
