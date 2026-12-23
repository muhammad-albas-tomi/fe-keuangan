import type { AxiosResponseTransformer } from 'axios'

import { api } from '#/lib/axios'
import type {
  MonthlyReportDto,
  MonthlyReportParams,
  ReportPeriodDto,
  TransactionsCsvParams,
} from '#/types/api/report'
import type { Response } from '#/types/response'

/**
 * Rentang ekspor wajib eksplisit: nama berkas dibentuk dari parameter karena
 * `Content-Disposition` tidak terekspos lewat CORS.
 */
export type TransactionsCsvRange = Required<TransactionsCsvParams>

/** `GET /reports/periods` (#38): anggaran ber-`income`, terbaru dulu (maks 24). */
export async function fetchReportPeriods() {
  const response =
    await api.get<Response<ReportPeriodDto[]>>('/reports/periods')

  return response.data.data
}

/** `GET /reports/monthly?periodStart=` (#39). Tanpa `periodStart`: periode terbaru. */
export async function fetchMonthlyReport(params: MonthlyReportParams = {}) {
  const response = await api.get<Response<MonthlyReportDto>>(
    '/reports/monthly',
    { params },
  )

  return response.data.data
}

/**
 * Body sukses tetap `ArrayBuffer` apa adanya (BOM UTF-8 ikut). Body error
 * diurai ke objek JSON agar interceptor membentuk `ApiError` ber-`code`
 * (mis. `dateRangeInvalid`, `exportTooLarge`) dan 401 tetap memicu refresh.
 * Harus sinkron: karena itu `arraybuffer`, bukan `blob`.
 */
const parseErrorBody: AxiosResponseTransformer = (data, _headers, status) => {
  if (
    status === undefined ||
    (status >= 200 && status < 300) ||
    !(data instanceof ArrayBuffer)
  ) {
    return data
  }

  try {
    return JSON.parse(new TextDecoder().decode(data)) as unknown
  } catch {
    return data
  }
}

/** `GET /exports/transactions.csv` (#40) sebagai Blob, byte persis dari server. */
export async function fetchTransactionsCsv(range: TransactionsCsvRange) {
  const response = await api.get<ArrayBuffer>('/exports/transactions.csv', {
    params: { from: range.from, to: range.to },
    responseType: 'arraybuffer',
    transformResponse: parseErrorBody,
  })

  return new Blob([response.data], { type: 'text/csv;charset=utf-8' })
}

/** Sama dengan nama dari `Content-Disposition` server. */
export function transactionsCsvFilename(range: TransactionsCsvRange) {
  return `transaksi-${range.from}-${range.to}.csv`
}
