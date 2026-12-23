import { useId } from 'react'
import type { ReactNode } from 'react'

import { STATUS_STYLE } from '#/components/budget/status'
import { formatLocalDate } from '#/components/transactions/transaction-values'
import { StatusBadge } from '#/components/ui'
import { cardClass, cx } from '#/components/ui/cx'
import type { Status } from '#/shared/budget-engine/budget-engine'
import type { MonthlyReportDto } from '#/types/api/report'
import { formatRupiah } from '#/utils/rupiah'

import { formatShare } from './report-values'

const KIND_LABEL = { fixed: 'Tetap', flexible: 'Fleksibel' } as const
const DAY_STATUSES: readonly Status[] = ['green', 'yellow', 'red']
const COLOR_WORD: Record<Status, string> = {
  green: 'Hijau',
  yellow: 'Kuning',
  red: 'Merah',
}
const STATUS_DOT: Record<Status, string> = {
  green: 'bg-brand',
  yellow: 'bg-warn',
  red: 'bg-danger',
}

function Card({
  title,
  children,
  aside,
}: {
  title: string
  children: ReactNode
  aside?: ReactNode
}) {
  const titleId = useId()

  return (
    <section
      aria-labelledby={titleId}
      className={cx(cardClass, 'flex flex-col gap-4 p-5')}
    >
      <header className="flex flex-wrap items-start justify-between gap-2">
        <h2 className="text-base font-medium text-ink" id={titleId}>
          {title}
        </h2>
        {aside}
      </header>
      {children}
    </section>
  )
}

function Row({
  term,
  children,
  strong = false,
  className,
}: {
  term: ReactNode
  children: ReactNode
  strong?: boolean
  className?: string
}) {
  return (
    <div
      className={cx(
        'flex flex-wrap items-baseline justify-between gap-x-3',
        strong && 'border-t border-line pt-2',
      )}
    >
      <dt className={strong ? 'font-medium text-ink' : 'text-ink-muted'}>
        {term}
      </dt>
      <dd
        className={cx(
          'tabular-nums',
          strong ? 'font-medium' : 'text-ink',
          className,
        )}
      >
        {children}
      </dd>
    </div>
  )
}

/** Batang dekoratif; angkanya selalu juga ditulis sebagai teks. */
function Bar({ percent, tone }: { percent: number; tone: string }) {
  return (
    <div
      aria-hidden="true"
      className="h-2 overflow-hidden rounded-full bg-surface-muted"
    >
      <div
        className={cx('h-full rounded-full', tone)}
        style={{ width: `${Math.min(100, Math.max(0, percent))}%` }}
      />
    </div>
  )
}

/** Pemasukan sampai sisa/lewat dana fleksibel, dengan tanda periode berjalan. */
export function ReportSummary({ report }: { report: MonthlyReportDto }) {
  const remaining = report.flexibleFund - report.flexibleSpent

  return (
    <Card
      aside={
        <StatusBadge tone={report.isComplete ? 'neutral' : 'warn'}>
          {report.isComplete ? 'Selesai' : 'Berjalan'}
        </StatusBadge>
      }
      title="Ringkasan"
    >
      <p className="-mt-3 text-sm text-ink-muted">
        {formatLocalDate(report.periodStart)} –{' '}
        {formatLocalDate(report.periodEnd)} · {report.totalDays} hari
      </p>
      {report.isComplete ? null : (
        <p className="text-sm text-ink-muted">
          Periode ini masih berjalan, jadi angkanya sementara: belanja dihitung
          sampai hari ini dan masih bisa berubah.
        </p>
      )}
      <dl className="flex flex-col gap-2 text-sm">
        <Row term="Pemasukan">{formatRupiah(report.income)}</Row>
        <Row term="Tagihan tetap">{formatRupiah(report.fixedTotal)}</Row>
        <Row term="Target tabungan">{formatRupiah(report.savingsTarget)}</Row>
        <Row
          className={report.flexibleFund < 0 ? 'text-danger' : undefined}
          strong
          term="Dana fleksibel"
        >
          {formatRupiah(report.flexibleFund)}
        </Row>
        <Row term="Belanja fleksibel">{formatRupiah(report.flexibleSpent)}</Row>
        <Row
          className={remaining < 0 ? 'text-danger' : 'text-brand'}
          strong
          term={
            remaining < 0
              ? 'Lewat dari dana fleksibel'
              : report.isComplete
                ? 'Sisa dana fleksibel'
                : 'Sisa sampai hari ini'
          }
        >
          {formatRupiah(Math.abs(remaining))}
        </Row>
      </dl>
      {report.flexibleFund < 0 ? (
        <p className="text-sm text-danger">
          Dana fleksibel minus: pemasukan belum cukup untuk tagihan tetap dan
          target tabungan.
        </p>
      ) : null}
    </Card>
  )
}

/** Tabungan tercapai dibanding target (sisa uang, bukan saldo nyata). */
export function ReportSavings({ report }: { report: MonthlyReportDto }) {
  const { target, achieved } = report.savings

  if (target === 0) {
    return (
      <Card title="Tabungan">
        <p className="text-sm text-ink-muted">
          Kamu tidak memasang target tabungan untuk periode ini.
        </p>
      </Card>
    )
  }

  const shortfall = target - achieved
  const percent = Math.floor((achieved * 100) / target)

  return (
    <Card title="Tabungan">
      <div className="flex flex-col gap-2">
        <p className="text-sm text-ink" data-testid="savings-achieved">
          Tercapai{' '}
          <span className="font-medium tabular-nums">
            {formatRupiah(achieved)}
          </span>{' '}
          dari target{' '}
          <span className="tabular-nums">{formatRupiah(target)}</span> (
          {percent}%){report.isComplete ? '' : ', sementara'}
        </p>
        <Bar percent={percent} tone={shortfall > 0 ? 'bg-warn' : 'bg-brand'} />
        <p
          className={cx(
            'text-sm font-medium',
            shortfall > 0 ? 'text-warn-ink' : 'text-brand',
          )}
        >
          {shortfall > 0
            ? `Kurang ${formatRupiah(shortfall)} dari target.`
            : 'Target tabungan tercapai.'}
        </p>
      </div>
      <p className="text-sm text-ink-muted">
        Angka ini adalah sisa uang periode ini (pemasukan dikurangi tagihan
        tetap dan belanja), bukan saldo tabungan yang benar-benar kamu sisihkan.
      </p>
    </Card>
  )
}

/** Belanja per kategori dalam urutan server, dengan jatah bila ada. */
export function ReportCategories({ report }: { report: MonthlyReportDto }) {
  const categories = report.expenseByCategory
  const total = categories.reduce((sum, category) => sum + category.amount, 0)

  return (
    <Card title="Belanja per kategori">
      {categories.length === 0 ? (
        <p className="text-sm text-ink-muted">
          Belum ada belanja di periode ini.
        </p>
      ) : (
        <ul className="flex flex-col gap-4">
          {categories.map((category) => {
            const over =
              category.allocated !== null &&
              category.amount > category.allocated

            return (
              <li className="flex flex-col gap-1.5" key={category.categoryId}>
                <div className="flex items-baseline justify-between gap-3">
                  <p className="min-w-0 text-sm font-medium text-ink [overflow-wrap:anywhere]">
                    {category.name}{' '}
                    <span className="font-normal text-ink-muted">
                      · {KIND_LABEL[category.kind]}
                    </span>
                  </p>
                  <p className="shrink-0 text-sm text-ink tabular-nums">
                    {formatRupiah(category.amount)}
                  </p>
                </div>
                <Bar
                  percent={total > 0 ? (category.amount * 100) / total : 0}
                  tone={over ? 'bg-danger' : 'bg-brand'}
                />
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-ink-muted">
                  <span>
                    {category.amount === 0
                      ? 'Belum ada belanja'
                      : `${formatShare(category.amount, total)} dari total belanja`}
                  </span>
                  {category.allocated === null ? null : (
                    <span className="tabular-nums">
                      Jatah {formatRupiah(category.allocated)}
                    </span>
                  )}
                </div>
                {over && category.allocated !== null ? (
                  <StatusBadge className="self-start" tone="bad">
                    Lewat jatah{' '}
                    {formatRupiah(category.amount - category.allocated)}
                  </StatusBadge>
                ) : null}
              </li>
            )
          })}
        </ul>
      )}
    </Card>
  )
}

/** Jumlah hari hijau/kuning/merah dengan label kata. */
export function ReportDays({ report }: { report: MonthlyReportDto }) {
  const { days } = report

  return (
    <Card title="Status harian">
      {days.tracked === 0 ? (
        <p className="text-sm text-ink-muted">
          Belum ada hari yang bisa dihitung di periode ini. Hari dihitung sejak
          kamu pertama kali mengisi pemasukan, dan hari ini baru masuk hitungan
          besok.
        </p>
      ) : (
        <>
          <p className="-mt-2 text-sm text-ink-muted">
            Dari {days.tracked} hari yang tercatat
            {report.isComplete ? '' : ', hari ini belum dihitung'}.
          </p>
          <ul className="flex flex-col gap-2">
            {DAY_STATUSES.map((status) => (
              <li
                className="flex items-center justify-between gap-3 text-sm"
                key={status}
              >
                <span className="flex items-center gap-2 text-ink">
                  <span
                    aria-hidden="true"
                    className={cx('size-3 rounded-full', STATUS_DOT[status])}
                  />
                  {COLOR_WORD[status]} · {STATUS_STYLE[status].label}
                </span>
                <span className="font-medium text-ink tabular-nums">
                  {days[status]} hari
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      {days.untracked > 0 ? (
        <p className="text-sm text-ink-muted">
          Ada {days.untracked} hari yang statusnya belum tercatat, jadi tidak
          ikut dihitung di sini.
        </p>
      ) : null}
    </Card>
  )
}
