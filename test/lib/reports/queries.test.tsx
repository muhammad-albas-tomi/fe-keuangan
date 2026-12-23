import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'

import { NETWORK_ERROR_MESSAGE } from '#/lib/auth'
import { api } from '#/lib/axios'
import { errorMessages } from '#/lib/errors/map'
import { mapExportError } from '#/lib/reports/errors'
import {
  useDownloadTransactionsCsv,
  useMonthlyReport,
  useReportPeriods,
} from '#/lib/reports/queries'

import {
  BOM,
  binaryError,
  bytes,
  item,
  makeMonthlyReport,
  makePeriod,
  ok,
  readBytes,
  requests,
  serve,
} from './fixtures'

function setup() {
  const client = new QueryClient()
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  )

  return { client, wrapper }
}

function uri(index = 0) {
  return decodeURIComponent(api.getUri(requests[index]))
}

const RANGE = { from: '2026-11-01', to: '2026-11-30' }

describe('lib/reports/queries', () => {
  const original = {
    create: URL.createObjectURL,
    revoke: URL.revokeObjectURL,
  }

  afterEach(() => {
    URL.createObjectURL = original.create
    URL.revokeObjectURL = original.revoke
    jest.restoreAllMocks()
  })

  it('useReportPeriods: GET /reports/periods', async () => {
    const { wrapper } = setup()
    const periods = [
      makePeriod(),
      makePeriod({
        periodStart: '2026-11-01',
        periodEnd: '2026-11-30',
        isComplete: true,
      }),
    ]

    serve({ 'GET /reports/periods': (config) => item(config, periods) })

    const { result } = renderHook(() => useReportPeriods(), { wrapper })

    await waitFor(() => expect(result.current.data).toEqual(periods))
  })

  it('useMonthlyReport: tiap periodStart kueri sendiri; tanpa periodStart = periode terbaru', async () => {
    const { wrapper } = setup()
    const latest = makeMonthlyReport({ periodStart: '2026-12-01' })
    const november = makeMonthlyReport()

    serve({
      'GET /reports/monthly': (config) =>
        item(
          config,
          api.getUri(config).includes('periodStart=') ? november : latest,
        ),
    })

    const { result } = renderHook(
      () => ({
        latest: useMonthlyReport(),
        november: useMonthlyReport({ periodStart: '2026-11-01' }),
      }),
      { wrapper },
    )

    await waitFor(() => {
      expect(result.current.latest.data).toEqual(latest)
      expect(result.current.november.data).toEqual(november)
    })
    expect(requests.map((_, index) => uri(index)).sort()).toEqual([
      expect.stringMatching(/\/reports\/monthly$/),
      expect.stringMatching(/\/reports\/monthly\?periodStart=2026-11-01$/),
    ])
  })

  it('useMonthlyReport: budgetNotFound sampai sebagai ApiError tanpa retry', async () => {
    const { wrapper } = setup()

    serve({
      'GET /reports/monthly': (config) =>
        binaryError(config, 404, [{ code: 'budgetNotFound' }]),
    })

    const { result } = renderHook(
      () => useMonthlyReport({ periodStart: '2026-01-01' }),
      { wrapper },
    )

    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(result.current.error).toMatchObject({ status: 404 })
    expect(requests).toHaveLength(1)
  })

  describe('useDownloadTransactionsCsv', () => {
    it('mengunduh berkas transaksi-<from>-<to>.csv berisi byte server', async () => {
      const { wrapper } = setup()
      const body = Uint8Array.from([
        ...BOM,
        ...new Uint8Array(bytes('a,b\r\n')),
      ])
      const blobs: Blob[] = []
      const downloads: string[] = []

      URL.createObjectURL = (blob: Blob) => {
        blobs.push(blob)

        return 'blob:unduhan'
      }
      URL.revokeObjectURL = () => undefined
      jest
        .spyOn(HTMLAnchorElement.prototype, 'click')
        .mockImplementation(function (this: HTMLAnchorElement) {
          downloads.push(this.download)
        })
      serve({
        'GET /exports/transactions.csv': (config) => ok(config, body.buffer),
      })

      const { result } = renderHook(() => useDownloadTransactionsCsv(), {
        wrapper,
      })

      await act(async () => {
        await result.current.mutateAsync(RANGE)
      })

      expect(uri()).toMatch(/\?from=2026-11-01&to=2026-11-30$/)
      expect(downloads).toEqual(['transaksi-2026-11-01-2026-11-30.csv'])
      expect(await readBytes(blobs[0])).toEqual(Array.from(body))
    })

    it('400 exportTooLarge: tidak ada unduhan, dipetakan ke pesan form', async () => {
      const { wrapper } = setup()
      const click = jest.spyOn(HTMLAnchorElement.prototype, 'click')

      serve({
        'GET /exports/transactions.csv': (config) =>
          binaryError(config, 400, [{ code: 'exportTooLarge' }]),
      })

      const { result } = renderHook(() => useDownloadTransactionsCsv(), {
        wrapper,
      })
      let error: unknown

      await act(async () => {
        error = await result.current
          .mutateAsync(RANGE)
          .catch((reason: unknown) => reason)
      })

      expect(mapExportError(error)).toEqual({
        form: errorMessages.exportTooLarge,
      })
      expect(click).not.toHaveBeenCalled()
    })

    it('offline: ditolak sebagai error jaringan tanpa request', async () => {
      const { wrapper } = setup()

      jest.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
      serve({})

      const { result } = renderHook(() => useDownloadTransactionsCsv(), {
        wrapper,
      })
      let error: unknown

      await act(async () => {
        error = await result.current
          .mutateAsync(RANGE)
          .catch((reason: unknown) => reason)
      })

      expect(error).toMatchObject({ type: 'network_error' })
      expect(mapExportError(error)).toEqual({ form: NETWORK_ERROR_MESSAGE })
      expect(requests).toHaveLength(0)
    })
  })
})
