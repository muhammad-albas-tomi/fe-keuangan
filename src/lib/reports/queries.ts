import { useMutation, useQuery } from '@tanstack/react-query'

import { onlineOnly } from '#/lib/notifications/online-only'
import type { MonthlyReportParams } from '#/types/api/report'

import {
  fetchMonthlyReport,
  fetchReportPeriods,
  fetchTransactionsCsv,
  transactionsCsvFilename,
} from './api'
import type { TransactionsCsvRange } from './api'
import { triggerDownload } from './download'

/** Awalan semua kueri laporan: target invalidasi. */
export const reportsQueryKey: string[] = ['reports']

export const reportPeriodsQueryKey = [...reportsQueryKey, 'periods']

/** `null` = periode terbaru (bawaan server). */
export function monthlyReportQueryKey(params: MonthlyReportParams) {
  return [...reportsQueryKey, 'monthly', params.periodStart ?? null]
}

/** Daftar periode laporan. Online saja: kueri ditahan selama offline. */
export function useReportPeriods() {
  return useQuery({
    queryKey: reportPeriodsQueryKey,
    queryFn: fetchReportPeriods,
    retry: false,
  })
}

/**
 * Laporan bulanan. `budgetNotFound` (404) dan `incomeRequired` (400) sampai
 * sebagai `ApiError` (`hasErrorCode`) untuk tampilan kosong.
 */
export function useMonthlyReport(params: MonthlyReportParams = {}) {
  return useQuery({
    queryKey: monthlyReportQueryKey(params),
    queryFn: () => fetchMonthlyReport(params),
    retry: false,
  })
}

/** Unduh CSV transaksi `transaksi-<from>-<to>.csv`; offline ditolak tanpa request. */
export function useDownloadTransactionsCsv() {
  return useMutation({
    mutationFn: onlineOnly(async (range: TransactionsCsvRange) => {
      const blob = await fetchTransactionsCsv(range)

      triggerDownload(blob, transactionsCsvFilename(range))
    }),
    networkMode: 'always',
  })
}
