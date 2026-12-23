import { Link, useNavigate, useSearch } from '@tanstack/react-router'
import { useEffect } from 'react'

import { Button, EmptyState, Select } from '#/components/ui'
import { cx, noticeClass, pageTitleClass } from '#/components/ui/cx'
import { useOnlineStatus } from '#/hooks/use-online-status'
import { ApiError } from '#/lib/errors/api-error'
import { useMonthlyReport, useReportPeriods } from '#/lib/reports/queries'
import { useRefetchReportsAfterSync } from '#/lib/reports/sync'
import { useSyncStatus } from '#/lib/sync/status'
import { linkButtonClass } from '#/routes/(authenticated)/-components/link-button'

import { ReportDownload } from './report-download'
import {
  ReportCategories,
  ReportDays,
  ReportSavings,
  ReportSummary,
} from './report-sections'
import { formatPeriodLabel, periodOptionLabel } from './report-values'

/** Laporan butuh anggaran ber-pemasukan: ajakan mengisi, bukan layar error. */
function isNoIncomeError(error: unknown) {
  return (
    error instanceof ApiError &&
    (error.hasErrorCode('budgetNotFound') ||
      error.hasErrorCode('incomeRequired'))
  )
}

/**
 * Laporan bulanan (F10): ringkasan, tabungan, belanja per kategori, status
 * harian, dan unduh CSV untuk periode di `?periode=`. Semua angka dari server
 * (A-S4-4), jadi hanya transaksi yang sudah tersinkron yang terhitung.
 */
export function ReportsPage() {
  const { periode } = useSearch({ from: '/(authenticated)/reports/' })
  const navigate = useNavigate()
  const online = useOnlineStatus()
  const { pending } = useSyncStatus()
  const periodsQuery = useReportPeriods()
  const periods = periodsQuery.data
  const selected =
    periods?.find((period) => period.periodStart === periode) ?? periods?.[0]
  const reportQuery = useMonthlyReport(
    { periodStart: selected?.periodStart },
    { enabled: selected !== undefined },
  )

  useRefetchReportsAfterSync()

  // Periode di URL yang tidak ada di daftar: tampilkan periode terbaru dan
  // rapikan URL agar muat ulang tidak mengulang nilai yang salah.
  useEffect(() => {
    if (
      periode !== undefined &&
      periods &&
      !periods.some((period) => period.periodStart === periode)
    ) {
      void navigate({ to: '/reports', search: {}, replace: true })
    }
  }, [navigate, periode, periods])

  const report = reportQuery.data
  const noIncome =
    periods?.length === 0 ||
    (report === undefined && isNoIncomeError(reportQuery.error))

  function body() {
    if (!selected) {
      if (!online) return <OfflineState />
      if (periodsQuery.isError) {
        return <LoadError onRetry={() => void periodsQuery.refetch()} />
      }

      return <ReportSkeleton />
    }

    if (!report) {
      if (!online) return <OfflineState />
      if (reportQuery.isError) {
        return <LoadError onRetry={() => void reportQuery.refetch()} />
      }

      return <ReportSkeleton />
    }

    return (
      <>
        {!online ? (
          <div className={noticeClass} role="status">
            <p>
              Kamu sedang offline. Angka di bawah hasil terakhir dimuat dan
              belum diperbarui; laporan terbaru butuh koneksi internet.
            </p>
          </div>
        ) : reportQuery.isError ? (
          <div
            className={cx(noticeClass, 'flex flex-col items-start gap-2')}
            role="alert"
          >
            <p>
              Angka terbaru belum bisa dimuat. Yang tampil hasil terakhir
              dimuat.
            </p>
            <Button
              variant="outline"
              onClick={() => void reportQuery.refetch()}
            >
              Coba lagi
            </Button>
          </div>
        ) : (
          <p aria-live="polite" className="min-h-5 text-sm text-ink-muted">
            {reportQuery.isFetching ? 'Memperbarui angka…' : ''}
          </p>
        )}
        <ReportSummary report={report} />
        <ReportSavings report={report} />
        <ReportCategories report={report} />
        <ReportDays report={report} />
      </>
    )
  }

  return (
    <div className="flex flex-1 flex-col gap-5">
      <h1 className={pageTitleClass}>Laporan</h1>

      {noIncome ? (
        <NoIncomeState />
      ) : (
        <>
          {periods && selected ? (
            <Select
              hint={
                selected.isComplete
                  ? undefined
                  : 'Periode berjalan: angkanya sementara sampai hari ini.'
              }
              label="Periode"
              options={periods.map((period) => ({
                value: period.periodStart,
                label: periodOptionLabel(period),
              }))}
              value={selected.periodStart}
              onChange={(event) =>
                void navigate({
                  to: '/reports',
                  search: { periode: event.target.value },
                  replace: true,
                })
              }
            />
          ) : null}

          {selected && pending > 0 ? (
            <div className={noticeClass} role="status">
              <p>
                {pending} catatan di perangkat ini belum tersinkron, jadi belum
                dihitung di laporan maupun berkas CSV. Angka diperbarui otomatis
                setelah tersinkron.
              </p>
            </div>
          ) : null}

          {body()}

          {selected ? (
            <ReportDownload
              key={selected.periodStart}
              label={formatPeriodLabel(selected)}
              online={online}
              period={selected}
            />
          ) : null}
        </>
      )}
    </div>
  )
}

function NoIncomeState() {
  return (
    <EmptyState
      action={
        <Link className={linkButtonClass('primary')} to="/onboarding">
          Isi pemasukan
        </Link>
      }
      description="Laporan bulanan muncul setelah pemasukan bulananmu terisi. Isi dulu, lalu catat belanjamu seperti biasa."
      title="Belum ada laporan"
    />
  )
}

function OfflineState() {
  return (
    <div role="status">
      <EmptyState
        description="Angka laporan dihitung di server. Sambungkan ke internet untuk melihatnya."
        title="Laporan butuh koneksi internet"
      />
    </div>
  )
}

function LoadError({ onRetry }: { onRetry: () => void }) {
  return (
    <div role="alert">
      <EmptyState
        action={
          <Button variant="secondary" onClick={onRetry}>
            Coba lagi
          </Button>
        }
        description="Periksa koneksi internet, lalu coba lagi."
        title="Laporan belum bisa dimuat"
      />
    </div>
  )
}

function ReportSkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col gap-4" role="status">
      <span className="sr-only">Memuat laporan…</span>
      {[0, 1, 2].map((row) => (
        <div
          className="h-40 rounded-card bg-surface-muted motion-safe:animate-pulse"
          key={row}
        />
      ))}
    </div>
  )
}
