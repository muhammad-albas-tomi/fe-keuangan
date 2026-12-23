import { useId } from 'react'

import { formatLocalDate } from '#/components/transactions/transaction-values'
import { Button } from '#/components/ui'
import { cardClass, cx } from '#/components/ui/cx'
import { ApiError } from '#/lib/errors/api-error'
import { transactionsCsvFilename } from '#/lib/reports/api'
import type { TransactionsCsvRange } from '#/lib/reports/api'
import { mapExportError } from '#/lib/reports/errors'
import { useDownloadTransactionsCsv } from '#/lib/reports/queries'
import type { ReportPeriodDto } from '#/types/api/report'

// Rentang tidak bisa diubah di layar ini, jadi saran bawaan "perkecil rentang"
// tidak berlaku.
const TOO_LARGE_MESSAGE =
  'Transaksi periode ini terlalu banyak untuk diunduh sekaligus (lebih dari 50.000 baris).'

function downloadErrorMessage(error: unknown) {
  if (error instanceof ApiError && error.hasErrorCode('exportTooLarge')) {
    return TOO_LARGE_MESSAGE
  }

  return Object.values(mapExportError(error))[0]
}

export interface ReportDownloadProps {
  period: ReportPeriodDto
  /** Label periode yang sama dengan pemilih. */
  label: string
  online: boolean
}

/**
 * Unduh CSV transaksi satu periode (`from = periodStart`, `to = periodEnd`).
 * Dipasang ulang (`key`) setiap periode berganti agar status unduhan lama
 * tidak terbawa.
 */
export function ReportDownload({ period, label, online }: ReportDownloadProps) {
  const titleId = useId()
  const offlineId = useId()
  const download = useDownloadTransactionsCsv()
  const range: TransactionsCsvRange = {
    from: period.periodStart,
    to: period.periodEnd,
  }

  return (
    <section
      aria-labelledby={titleId}
      className={cx(cardClass, 'flex flex-col gap-3 p-5')}
    >
      <h2 className="text-base font-medium text-ink" id={titleId}>
        Unduh transaksi
      </h2>
      <p className="text-sm text-ink-muted">
        Semua transaksi {label} ({formatLocalDate(range.from)} –{' '}
        {formatLocalDate(range.to)}) dalam berkas CSV yang bisa dibuka di Excel
        atau Google Sheets.
      </p>
      <Button
        aria-describedby={online ? undefined : offlineId}
        disabled={!online}
        loading={download.isPending}
        loadingText="Mengunduh…"
        variant="outline"
        onClick={() => download.mutate(range)}
      >
        Unduh CSV
      </Button>
      {online ? null : (
        <p className="text-sm text-ink-muted" id={offlineId}>
          Unduh butuh koneksi internet.
        </p>
      )}
      {download.isSuccess ? (
        <p className="text-sm text-brand" role="status">
          Berkas {transactionsCsvFilename(range)} sudah diunduh.
        </p>
      ) : null}
      {download.isError ? (
        <p className="text-sm text-danger" role="alert">
          Berkas belum terunduh. {downloadErrorMessage(download.error)}
        </p>
      ) : null}
    </section>
  )
}
