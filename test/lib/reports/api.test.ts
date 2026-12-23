import { authHttp } from '#/lib/auth'
import { authStore, defaultInitState } from '#/lib/auth/store'
import { api, navigation } from '#/lib/axios'
import { ApiError } from '#/lib/errors/api-error'
import {
  fetchMonthlyReport,
  fetchReportPeriods,
  fetchTransactionsCsv,
  transactionsCsvFilename,
} from '#/lib/reports/api'

import {
  BOM,
  binaryError,
  bytes,
  item,
  makeMonthlyReport,
  makePeriod,
  makeSession,
  ok,
  readBytes,
  requests,
  serve,
} from './fixtures'

const RANGE = { from: '2026-12-01', to: '2026-12-23' }
const CSV =
  'tanggal,waktu,jenis,sumber,akun,akun_tujuan,kategori,nominal,catatan,id\r\n' +
  "2026-12-02,2026-12-02T09:00:00+07:00,pengeluaran,manual,Tunai,,Makan,25000,'=SUM(A1),t-1\r\n"

function uri(index = 0) {
  return decodeURIComponent(api.getUri(requests[index]))
}

async function rejection(promise: Promise<unknown>) {
  const error = await promise.catch((reason: unknown) => reason)

  expect(error).toBeInstanceOf(ApiError)

  return error as ApiError
}

describe('lib/reports/api', () => {
  it('GET /reports/periods', async () => {
    const periods = [makePeriod()]

    serve({ 'GET /reports/periods': (config) => item(config, periods) })

    await expect(fetchReportPeriods()).resolves.toEqual(periods)
    expect(uri()).toMatch(/\/reports\/periods$/)
  })

  it('GET /reports/monthly: periodStart dikirim bila ada, tanpa query bila tidak', async () => {
    const report = makeMonthlyReport()

    serve({ 'GET /reports/monthly': (config) => item(config, report) })

    await expect(
      fetchMonthlyReport({ periodStart: '2026-11-01' }),
    ).resolves.toEqual(report)
    await fetchMonthlyReport()

    expect(uri(0)).toMatch(/\/reports\/monthly\?periodStart=2026-11-01$/)
    expect(uri(1)).toMatch(/\/reports\/monthly$/)
  })

  describe('fetchTransactionsCsv', () => {
    it('GET from/to sebagai arraybuffer; byte (termasuk BOM) sampai utuh di Blob', async () => {
      const body = Uint8Array.from([...BOM, ...new Uint8Array(bytes(CSV))])

      serve({
        'GET /exports/transactions.csv': (config) => ok(config, body.buffer),
      })

      const blob = await fetchTransactionsCsv(RANGE)

      expect(uri()).toMatch(
        /\/exports\/transactions\.csv\?from=2026-12-01&to=2026-12-23$/,
      )
      expect(requests[0].responseType).toBe('arraybuffer')
      expect(blob.type).toBe('text/csv;charset=utf-8')
      expect(await readBytes(blob)).toEqual(Array.from(body))
    })

    it.each([
      ['dateRangeInvalid', 'to'],
      ['exportTooLarge', null],
    ])(
      '400 %s dari body biner jadi ApiError dengan kode dan attr',
      async (code, attr) => {
        serve({
          'GET /exports/transactions.csv': (config) =>
            binaryError(config, 400, [{ code, attr }]),
        })

        const error = await rejection(fetchTransactionsCsv(RANGE))

        expect(error.status).toBe(400)
        expect(error.isValidationError()).toBe(true)
        expect(error.getErrorCodes()).toEqual([code])
        expect(error.getFirstError()?.attr).toBe(attr)
      },
    )

    it('body error bukan JSON tetap ApiError dengan status asli', async () => {
      serve({
        'GET /exports/transactions.csv': (config) =>
          binaryError(config, 502, [], bytes('<html>Bad Gateway</html>')),
      })

      const error = await rejection(fetchTransactionsCsv(RANGE))

      expect(error.status).toBe(502)
      expect(error.isServerError()).toBe(true)
    })

    describe('401', () => {
      let toSignIn: jest.SpyInstance
      let refreshCalls: number

      beforeEach(() => {
        refreshCalls = 0
        authStore.getState().setSession(makeSession('access-lama'))
        authHttp.defaults.adapter = (config) => {
          refreshCalls++

          return Promise.resolve(
            ok(config, { data: makeSession('access-baru') }),
          )
        }
        toSignIn = jest
          .spyOn(navigation, 'toSignIn')
          .mockImplementation(() => undefined)
      })

      afterEach(() => {
        toSignIn.mockRestore()
        authStore.setState(defaultInitState)
      })

      it('refresh lalu mengulang permintaan yang sama; byte tetap utuh', async () => {
        const body = Uint8Array.from([...BOM, ...new Uint8Array(bytes(CSV))])

        serve({
          'GET /exports/transactions.csv': (config) =>
            config.headers.Authorization === 'Bearer access-baru'
              ? ok(config, body.buffer)
              : binaryError(config, 401, [{ code: 'tokenInvalid' }]),
        })

        const blob = await fetchTransactionsCsv(RANGE)

        expect(refreshCalls).toBe(1)
        expect(toSignIn).not.toHaveBeenCalled()
        expect(requests.map((r) => r.headers.Authorization)).toEqual([
          'Bearer access-lama',
          'Bearer access-baru',
        ])
        expect(requests[1].responseType).toBe('arraybuffer')
        expect(uri(1)).toMatch(/\?from=2026-12-01&to=2026-12-23$/)
        expect(await readBytes(blob)).toEqual(Array.from(body))
      })
    })
  })

  it('nama berkas dibentuk dari rentang', () => {
    expect(transactionsCsvFilename(RANGE)).toBe(
      'transaksi-2026-12-01-2026-12-23.csv',
    )
  })
})
