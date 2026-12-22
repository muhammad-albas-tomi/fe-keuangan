import { useNavigate } from '@tanstack/react-router'

import { STATUS_STYLE } from '#/components/budget/status'
import { Button, EmptyState, StatusBadge } from '#/components/ui'
import type { StatusTone } from '#/components/ui'
import { cardClass, cx } from '#/components/ui/cx'
import type { DailyLimitView } from '#/lib/budgets/daily-limit'
import type { Status } from '#/shared/budget-engine/budget-engine'
import { formatRupiah, formatThousands } from '#/utils/rupiah'

// D-02: hijau aman, kuning waspada, merah melewati batas.
const STATUS_TONE: Record<Status, StatusTone> = {
  green: 'good',
  yellow: 'warn',
  red: 'bad',
}
const STATUS_BAR: Record<Status, string> = {
  green: 'bg-brand',
  yellow: 'bg-warn',
  red: 'bg-danger',
}

// Angka panjang mengecil agar tidak meluber di layar 360px.
function limitSizeClass(length: number) {
  if (length <= 7) return 'text-6xl'
  if (length <= 9) return 'text-5xl'

  return 'text-4xl'
}

/**
 * Perbandingan B_h hari ini dengan rencana awal floor(F / totalDays) (F07-2,
 * D-05). Arahnya ditulis dengan kata, bukan hanya warna.
 */
function PlanComparison({
  limit,
  initialPlan,
}: Pick<DailyLimitView, 'limit' | 'initialPlan'>) {
  const difference = limit - initialPlan

  return (
    <p className="text-sm text-ink-muted" data-testid="plan-comparison">
      Rencana awal{' '}
      <span className="text-ink tabular-nums">{formatRupiah(initialPlan)}</span>
      /hari.{' '}
      {difference === 0 ? (
        'Hari ini sesuai rencana.'
      ) : (
        <>
          Hari ini{' '}
          <span
            className={cx(
              'font-medium tabular-nums',
              difference > 0 ? 'text-brand' : 'text-warn-ink',
            )}
          >
            {formatRupiah(Math.abs(difference))}{' '}
            {difference > 0 ? 'lebih tinggi' : 'lebih rendah'}
          </span>{' '}
          dari rencana.
        </>
      )}
    </p>
  )
}

/**
 * Kartu utama Beranda: B_h hari ini sebagai angka terbesar berwarna status.
 * `fromServer`: semua angka (termasuk `spentToday`) dari `GET /daily-limit`
 * selama riwayat lokal belum lengkap; hanya transaksi yang sudah tersinkron
 * yang dihitung (A-S3-3), jadi tidak dicampur dengan angka lokal.
 */
export function DailyLimitCard({
  view,
  spentToday,
  fromServer = false,
}: {
  view: DailyLimitView
  spentToday: number
  fromServer?: boolean
}) {
  const style = STATUS_STYLE[view.status]
  const limitText = formatThousands(view.limit)
  const overspentToday = view.remainingToday < 0
  const usedPercent =
    view.limit > 0 ? Math.min(100, (spentToday / view.limit) * 100) : 100

  return (
    <section
      aria-label="Batas harian"
      className={cx(cardClass, 'flex flex-col gap-5 p-6')}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-ink-muted">Batas harian hari ini</p>
        <div className="flex gap-2">
          {view.projected ? <StatusBadge>Perkiraan</StatusBadge> : null}
          <StatusBadge tone={STATUS_TONE[view.status]}>
            {style.label}
          </StatusBadge>
        </div>
      </div>

      <p className="flex flex-wrap items-baseline gap-x-2">
        <span className="text-xl text-ink-muted">Rp</span>
        <span
          className={cx(
            'font-light tracking-tight tabular-nums [overflow-wrap:anywhere]',
            limitSizeClass(limitText.length),
            style.text,
          )}
          data-testid="daily-limit-value"
        >
          {limitText}
        </span>
        <span className="text-sm text-ink-muted">/ hari</span>
      </p>

      <div
        aria-hidden="true"
        className="h-2 overflow-hidden rounded-full bg-surface-muted"
      >
        <div
          className={cx('h-full rounded-full', STATUS_BAR[view.status])}
          style={{ width: `${usedPercent}%` }}
        />
      </div>

      <dl className="grid grid-cols-2 gap-x-4">
        <div className="flex flex-col gap-0.5">
          <dt className="text-sm text-ink-muted">Terpakai hari ini</dt>
          <dd
            className="text-xl font-light text-ink tabular-nums"
            data-testid="spent-today-value"
          >
            {formatRupiah(spentToday)}
          </dd>
        </div>
        <div className="flex flex-col gap-0.5">
          <dt className="text-sm text-ink-muted">
            {overspentToday ? 'Lewat batas' : 'Sisa hari ini'}
          </dt>
          <dd
            className={cx(
              'text-xl font-light tabular-nums',
              overspentToday ? 'text-danger' : 'text-ink',
            )}
            data-testid="remaining-today-value"
          >
            {formatRupiah(Math.abs(view.remainingToday))}
          </dd>
        </div>
      </dl>

      <PlanComparison initialPlan={view.initialPlan} limit={view.limit} />

      <p className="border-t border-line pt-4 text-sm text-ink-muted">
        {view.limit === 0
          ? 'Dana fleksibel periode ini sudah habis, tidak ada ruang belanja harian. '
          : null}
        Sisa dana periode{' '}
        <span className="tabular-nums" data-testid="remaining-period-value">
          {formatRupiah(view.remainingPeriod)}
        </span>
        , {view.daysLeft} hari lagi.
        {view.projected
          ? ' Periode baru belum dibuat di server, angka ini perkiraan.'
          : null}
      </p>

      {fromServer ? (
        <p className="text-xs text-ink-muted" role="status">
          Menyinkronkan riwayat transaksi, angka dari server. Catatan yang belum
          terkirim belum dihitung.
        </p>
      ) : null}
    </section>
  )
}

/** Pemasukan belum diisi (F02-4): tanpa F, B_h belum bisa dihitung. */
export function NoIncomeCard() {
  const navigate = useNavigate()

  return (
    <section
      aria-label="Batas harian"
      className={cx(cardClass, 'flex flex-col gap-4 p-6')}
    >
      <div className="flex flex-col gap-1">
        <h2 className="text-xl font-normal tracking-tight text-ink">
          Isi pemasukan untuk melihat batas harian
        </h2>
        <p className="text-sm text-ink-muted">
          Setelah pemasukan bulananmu terisi, batas belanja per hari muncul di
          sini. Kamu tetap bisa mencatat transaksi sekarang.
        </p>
      </div>
      <Button fullWidth onClick={() => void navigate({ href: '/onboarding' })}>
        Lanjutkan penyiapan
      </Button>
    </section>
  )
}

export function DailyLimitSkeleton() {
  return (
    <section
      aria-busy="true"
      aria-label="Batas harian"
      className={cx(cardClass, 'flex flex-col gap-4 p-6')}
      role="status"
    >
      <span className="sr-only">Memuat batas harian…</span>
      <span className="h-4 w-32 rounded-full bg-surface-muted motion-safe:animate-pulse" />
      <span className="h-14 w-52 rounded-control bg-surface-muted motion-safe:animate-pulse" />
      <span className="h-2 w-full rounded-full bg-surface-muted motion-safe:animate-pulse" />
    </section>
  )
}

export function DailyLimitError({ onRetry }: { onRetry: () => void }) {
  return (
    <div className={cardClass}>
      <EmptyState
        action={
          <Button variant="secondary" onClick={onRetry}>
            Coba lagi
          </Button>
        }
        description="Periksa koneksi internet, lalu coba lagi."
        title="Batas harian belum bisa dimuat"
      />
    </div>
  )
}
