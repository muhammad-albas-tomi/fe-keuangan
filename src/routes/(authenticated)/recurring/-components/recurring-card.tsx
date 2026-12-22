import { useId } from 'react'

import { Button, StatusBadge } from '#/components/ui'
import { cardClass, cx, noticeClass } from '#/components/ui/cx'
import { getMessageByCode } from '#/lib/errors/map'
import type { RecurringRuleDto } from '#/types/api/recurring'
import type { LocalDate } from '#/types/api/transaction'
import { formatRupiah } from '#/utils/rupiah'

import {
  TYPE_LABEL,
  describeSchedule,
  formatFriendlyDate,
} from './recurring-values'

const UNKNOWN_ERROR = 'Penyebabnya belum dikenali.'

export interface RecurringCardProps {
  rule: RecurringRuleDto
  today: LocalDate
  /** Nama akun dan kategori untuk baris keterangan; kosong bila belum dimuat. */
  accountName?: string
  categoryName?: string
  /** Mutasi dinonaktifkan: offline, data dari cache, atau aksi lain berjalan. */
  disabled: boolean
  onEdit: (rule: RecurringRuleDto) => void
  onTogglePause: (rule: RecurringRuleDto) => void
  onDelete: (rule: RecurringRuleDto) => void
}

/** Satu aturan: nominal, jadwal, jatuh tempo berikutnya, galat terakhir, aksi. */
export function RecurringCard({
  rule,
  today,
  accountName,
  categoryName,
  disabled,
  onEdit,
  onTogglePause,
  onDelete,
}: RecurringCardProps) {
  const titleId = useId()
  const paused = rule.pausedAt !== null
  const details = [TYPE_LABEL[rule.type], accountName, categoryName].filter(
    Boolean,
  )

  return (
    <li>
      <article
        aria-labelledby={titleId}
        className={cx(cardClass, 'flex flex-col gap-3 p-5')}
      >
        <header className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-0.5">
            <h3
              className="text-lg font-medium text-ink [overflow-wrap:anywhere]"
              id={titleId}
            >
              {rule.name}
            </h3>
            <p className="text-sm text-ink-muted">{details.join(' · ')}</p>
          </div>
          {paused ? <StatusBadge>Dijeda</StatusBadge> : null}
        </header>

        <p
          className={cx(
            'text-2xl font-light tracking-tight tabular-nums',
            rule.type === 'income' ? 'text-brand' : 'text-ink',
          )}
        >
          {formatRupiah(rule.amount)}
        </p>

        <dl className="flex flex-col gap-1 text-sm">
          <div className="flex flex-wrap justify-between gap-x-3">
            <dt className="text-ink-muted">Jadwal</dt>
            <dd className="text-ink">{describeSchedule(rule)}</dd>
          </div>
          {!paused && rule.nextRunOn ? (
            <div className="flex flex-wrap justify-between gap-x-3">
              <dt className="text-ink-muted">Berikutnya</dt>
              <dd className="text-ink">
                {formatFriendlyDate(rule.nextRunOn, today)}
              </dd>
            </div>
          ) : null}
        </dl>

        {rule.lastError ? (
          <div className={cx('flex items-start gap-2', noticeClass)}>
            <WarningIcon />
            <p>
              <span className="font-medium">
                Transaksi terakhir gagal dibuat.
              </span>{' '}
              {getMessageByCode(rule.lastError, UNKNOWN_ERROR)}
            </p>
          </div>
        ) : null}

        <div className="flex flex-wrap gap-2">
          <Button
            aria-label={`${paused ? 'Lanjutkan' : 'Jeda'} ${rule.name}`}
            disabled={disabled}
            variant="outline"
            onClick={() => onTogglePause(rule)}
          >
            {paused ? 'Lanjutkan' : 'Jeda'}
          </Button>
          <Button
            aria-label={`Ubah ${rule.name}`}
            disabled={disabled}
            variant="ghost"
            onClick={() => onEdit(rule)}
          >
            Ubah
          </Button>
          <Button
            aria-label={`Hapus ${rule.name}`}
            disabled={disabled}
            variant="ghost"
            onClick={() => onDelete(rule)}
          >
            Hapus
          </Button>
        </div>
      </article>
    </li>
  )
}

function WarningIcon() {
  return (
    <svg
      aria-hidden="true"
      className="mt-0.5 size-4 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="2"
      viewBox="0 0 24 24"
    >
      <path d="M12 9v4M12 17h.01" />
      <path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
    </svg>
  )
}
