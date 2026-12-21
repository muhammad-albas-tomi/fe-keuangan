import { BigNumber } from '#/components/ui'
import { cardClass, cx } from '#/components/ui/cx'
import type { Status } from '#/shared/budget-engine/budget-engine'
import { formatRupiah } from '#/utils/rupiah'

import { STATUS_STYLE } from './status'

export interface BudgetSummaryCardProps {
  /** P; `null` = belum diisi, kartu mengajak mengisi. */
  income: number | null
  /** T. */
  fixedTotal: number
  /** S periode ini. */
  savingsTarget: number
  /** F; `null` bila `income` null. */
  flexibleFund: number | null
  /** B_h; `null` bila belum bisa dihitung. */
  dailyLimit: number | null
  /** Warna status D-02 untuk B_h; tanpa status angka tampil netral. */
  status?: Status | null
  /** Perkiraan (periode baru belum dibuat, §3.5). */
  projected?: boolean
  loading?: boolean
  className?: string
}

/** Ringkasan F dan B_h dengan angka besar, plus rincian P − T − S. */
export function BudgetSummaryCard({
  income,
  fixedTotal,
  savingsTarget,
  flexibleFund,
  dailyLimit,
  status = null,
  projected = false,
  loading = false,
  className,
}: BudgetSummaryCardProps) {
  if (loading) {
    return (
      <section
        aria-busy="true"
        aria-label="Ringkasan anggaran"
        className={cx(cardClass, 'flex flex-col gap-4 p-6', className)}
        role="status"
      >
        <span className="h-4 w-24 animate-pulse rounded-full bg-surface-muted" />
        <span className="h-12 w-48 animate-pulse rounded-control bg-surface-muted" />
        <span className="h-8 w-36 animate-pulse rounded-control bg-surface-muted" />
      </section>
    )
  }

  if (income === null || flexibleFund === null) {
    return (
      <section
        aria-label="Ringkasan anggaran"
        className={cx(cardClass, 'flex flex-col gap-1 p-6', className)}
      >
        <p className="text-base font-medium text-ink">Belum ada pemasukan</p>
        <p className="text-sm text-ink-muted">
          Isi pemasukan bulanan untuk melihat dana fleksibel dan batas harian.
        </p>
      </section>
    )
  }

  const style = status ? STATUS_STYLE[status] : null
  const overspent = flexibleFund <= 0

  return (
    <section
      aria-label="Ringkasan anggaran"
      className={cx(cardClass, 'flex flex-col gap-5 p-6', className)}
    >
      <BigNumber
        caption={
          overspent
            ? 'Dana fleksibel habis, tidak ada ruang belanja harian.'
            : projected
              ? 'Perkiraan untuk periode berikutnya.'
              : undefined
        }
        label={
          <span className="flex items-center gap-2">
            Batas harian
            {style ? (
              <span
                className={cx(
                  'rounded-full px-3 py-0.5 text-xs font-medium',
                  style.badge,
                )}
              >
                {style.label}
              </span>
            ) : null}
            {projected ? (
              <span className="rounded-full bg-surface-muted px-3 py-0.5 text-xs font-medium text-ink-muted">
                Perkiraan
              </span>
            ) : null}
          </span>
        }
        unit="/ hari"
        value={
          <span
            className={cx('text-5xl', style ? style.text : 'text-ink')}
            data-testid="daily-limit-value"
          >
            {dailyLimit === null ? '–' : formatRupiah(dailyLimit)}
          </span>
        }
      />

      <BigNumber
        label="Dana fleksibel"
        unit="/ bulan"
        value={
          <span
            className={overspent ? 'text-danger' : undefined}
            data-testid="flexible-fund-value"
          >
            {formatRupiah(flexibleFund)}
          </span>
        }
      />

      <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-2 border-t border-line pt-4 text-sm">
        <dt className="text-ink-muted">Pemasukan</dt>
        <dd className="text-right text-ink tabular-nums">
          {formatRupiah(income)}
        </dd>
        <dt className="text-ink-muted">Tagihan tetap</dt>
        <dd className="text-right text-ink tabular-nums">
          −{formatRupiah(fixedTotal)}
        </dd>
        <dt className="text-ink-muted">Tabungan</dt>
        <dd className="text-right text-ink tabular-nums">
          −{formatRupiah(savingsTarget)}
        </dd>
      </dl>
    </section>
  )
}
