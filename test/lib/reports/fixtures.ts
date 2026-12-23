import { AxiosError } from 'axios'
import type { InternalAxiosRequestConfig } from 'axios'
import { TextDecoder, TextEncoder } from 'node:util'

import type { MonthlyReportDto, ReportPeriodDto } from '#/types/api/report'
import type { ErrorResponse } from '#/types/response'

// jsdom tidak menyediakan TextDecoder/TextEncoder (peramban punya), padahal
// unduh CSV mengurai body error biner dengan TextDecoder.
Object.assign(globalThis, { TextDecoder, TextEncoder })

/** UTF-8 sebagai `ArrayBuffer` realm tes, seperti `responseType: 'arraybuffer'`. */
export function bytes(text: string): ArrayBuffer {
  return Uint8Array.from(new TextEncoder().encode(text)).buffer
}

export const BOM = [0xef, 0xbb, 0xbf]

export function readBytes(blob: Blob) {
  return new Promise<number[]>((resolve, reject) => {
    const reader = new FileReader()

    reader.onload = () =>
      resolve(Array.from(new Uint8Array(reader.result as ArrayBuffer)))
    reader.onerror = () => reject(reader.error)
    reader.readAsArrayBuffer(blob)
  })
}

/** Error LazyNest yang body-nya masih biner (permintaan `arraybuffer`). */
export function binaryError(
  config: InternalAxiosRequestConfig,
  status: number,
  errors: Array<{ code: string; attr?: string | null }>,
  body: ArrayBuffer = bytes(
    JSON.stringify({
      type: status === 400 ? 'validationError' : 'clientError',
      errors: errors.map(({ code, attr = null }) => ({
        code,
        attr,
        detail: code,
      })),
      timestamp: '2026-12-23T03:00:00.000Z',
    } satisfies ErrorResponse),
  ),
): AxiosError {
  return new AxiosError(
    `HTTP ${status}`,
    AxiosError.ERR_BAD_REQUEST,
    config,
    {},
    { status, statusText: String(status), headers: {}, config, data: body },
  )
}

export function makePeriod(
  overrides: Partial<ReportPeriodDto> = {},
): ReportPeriodDto {
  return {
    periodStart: '2026-12-01',
    periodEnd: '2026-12-31',
    isComplete: false,
    ...overrides,
  }
}

export function makeMonthlyReport(
  overrides: Partial<MonthlyReportDto> = {},
): MonthlyReportDto {
  return {
    periodStart: '2026-11-01',
    periodEnd: '2026-11-30',
    totalDays: 30,
    isComplete: true,
    income: 8_000_000,
    fixedTotal: 3_000_000,
    savingsTarget: 1_500_000,
    flexibleFund: 3_500_000,
    flexibleSpent: 3_200_000,
    expenseByCategory: [
      {
        categoryId: 'cat-makan',
        name: 'Makan',
        kind: 'flexible',
        amount: 2_000_000,
        allocated: 2_100_000,
      },
    ],
    days: { green: 20, yellow: 5, red: 3, tracked: 28, untracked: 2 },
    savings: { target: 1_500_000, achieved: 1_500_000 },
    ...overrides,
  }
}

export { httpError, makeSession, networkError, ok } from '../auth/fixtures'
export { item, requests, serve } from '../budgets/fixtures'
