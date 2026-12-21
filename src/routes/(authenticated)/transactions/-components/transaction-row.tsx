import { Button, ListItem } from '#/components/ui'
import { cx } from '#/components/ui/cx'
import { SyncStateBadge } from '#/components/sync/sync-state-badge'
import type { TransactionRow } from '#/lib/transactions/view'
import { formatRupiah } from '#/utils/rupiah'

import { formInitialOf, rowSubtitle, rowTitle } from './history-values'

export interface TransactionRowItemProps {
  row: TransactionRow
  accountNames: ReadonlyMap<string, string>
  categoryNames: ReadonlyMap<string, string>
  /** Tindakan pada baris ini sedang berjalan: tombol panel dikunci. */
  busy: boolean
  onOpen: (row: TransactionRow) => void
  /** Menutup catatan `conflict`/`rejected` (versi server dipakai / dibuang). */
  onDiscard: (row: TransactionRow) => void
  /** Membuka form dengan isi yang ditolak server. */
  onFix: (row: TransactionRow) => void
  /** Mengantre ulang hapus yang ditolak server. */
  onRetryDelete: (row: TransactionRow) => void
}

/**
 * Satu baris riwayat. Baris `conflict`/`rejected` diikuti panel tindakan di
 * `<li>` tersendiri (tombol tidak boleh bersarang di dalam tombol baris).
 */
export function TransactionRowItem({
  row,
  accountNames,
  categoryNames,
  busy,
  onOpen,
  onDiscard,
  onFix,
  onRetryDelete,
}: TransactionRowItemProps) {
  // Tombstone hanya tampil karena ada catatan yang perlu ditutup; tidak bisa
  // diubah atau dihapus lagi.
  const gone = row.deletedAt !== null
  const sign = row.type === 'income' ? '+' : row.type === 'expense' ? '-' : ''
  const title = rowTitle(row, categoryNames)

  return (
    <>
      <ListItem
        subtitle={rowSubtitle(row, accountNames)}
        title={
          <span className={cx(gone && 'text-ink-muted line-through')}>
            {title}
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
        onClick={gone ? undefined : () => onOpen(row)}
      />
      {row.syncState === 'conflict' || row.syncState === 'rejected' ? (
        <li className="flex flex-col gap-3 border-b border-line bg-warn-soft px-5 py-4 text-sm text-warn-ink last:border-b-0">
          <AttentionPanel
            busy={busy}
            row={row}
            onDiscard={onDiscard}
            onFix={onFix}
            onRetryDelete={onRetryDelete}
          />
        </li>
      ) : null}
    </>
  )
}

type PanelProps = Pick<
  TransactionRowItemProps,
  'row' | 'busy' | 'onDiscard' | 'onFix' | 'onRetryDelete'
>

function AttentionPanel({
  row,
  busy,
  onDiscard,
  onFix,
  onRetryDelete,
}: PanelProps) {
  const { operation } = row
  const gone = row.deletedAt !== null

  if (row.syncState === 'conflict') {
    return (
      <>
        <p role="status">
          {gone
            ? 'Dihapus di perangkat lain; perubahanmu tidak dipakai.'
            : 'Diubah di perangkat lain; versi server dipakai.'}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            disabled={busy}
            variant="outline"
            onClick={() => onDiscard(row)}
          >
            {gone ? 'Tutup' : 'Terima versi server'}
          </Button>
        </div>
      </>
    )
  }

  // `rejected`: pesan Bahasa Indonesia sudah dipetakan dari kode server saat
  // sinkron (`lastError`).
  const retryDelete = operation?.deleted === true && !gone
  const fixable =
    !gone &&
    operation?.data !== undefined &&
    formInitialOf(operation.data) !== null

  return (
    <>
      <p role="status">
        {operation?.lastError ?? 'Server menolak perubahan ini.'}
      </p>
      <div className="flex flex-wrap gap-2">
        {retryDelete ? (
          <Button disabled={busy} onClick={() => onRetryDelete(row)}>
            Coba lagi
          </Button>
        ) : null}
        {fixable ? (
          <Button disabled={busy} onClick={() => onFix(row)}>
            Perbaiki
          </Button>
        ) : null}
        <Button
          disabled={busy}
          variant="outline"
          onClick={() => onDiscard(row)}
        >
          Buang
        </Button>
      </div>
    </>
  )
}
