import '../../lib/db/structured-clone'
import 'fake-indexeddb/auto'
import {
  QueryClient,
  QueryClientProvider,
  onlineManager,
} from '@tanstack/react-query'
import { RouterProvider, createMemoryHistory } from '@tanstack/react-router'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type {
  AxiosError,
  AxiosResponse,
  InternalAxiosRequestConfig,
} from 'axios'
import { deleteDB } from 'idb'

import { AuthProvider } from '#/lib/auth/context'
import { authStore, defaultInitState } from '#/lib/auth/store'
import { closeDb } from '#/lib/db/database'
import { enqueue } from '#/lib/db/outbox'
import { DB_NAME } from '#/lib/db/schema'
import { errorMessages } from '#/lib/errors/map'
import { markSynced } from '#/lib/sync/status'
import { getRouter } from '#/router'
import type { MonthlyReportDto } from '#/types/api/report'
import { formatRupiah } from '#/utils/rupiah'

import { deferred, makeSession } from '../../lib/auth/fixtures'
import { makeTransactionInput } from '../../lib/db/fixtures'
import {
  binaryError,
  bytes,
  httpError,
  item,
  makeMonthlyReport,
  makePeriod,
  networkError,
  ok,
  requests,
  serve,
} from '../../lib/reports/fixtures'

jest.mock('#/lib/sync/use-transaction-sync', () => ({
  useTransactionSync: jest.fn(),
}))
jest.mock('@sentry/react', () => ({ captureException: jest.fn() }))
jest.mock('@tanstack/react-router-devtools', () => ({
  TanStackRouterDevtoolsPanel: () => null,
}))

type Reply = AxiosResponse | AxiosError
type Handler = (config: InternalAxiosRequestConfig) => Reply | Promise<Reply>

const DECEMBER = makePeriod()
const NOVEMBER = makePeriod({
  periodStart: '2026-11-01',
  periodEnd: '2026-11-30',
  isComplete: true,
})
const PERIODS = [DECEMBER, NOVEMBER]

// Periode berjalan: F = 9 − 3,5 − 1 = 4,5 jt; U = 1,2 jt → sisa 3,3 jt.
const DECEMBER_REPORT = makeMonthlyReport({
  periodStart: '2026-12-01',
  periodEnd: '2026-12-31',
  totalDays: 31,
  isComplete: false,
  income: 9_000_000,
  fixedTotal: 3_500_000,
  savingsTarget: 1_000_000,
  flexibleFund: 4_500_000,
  flexibleSpent: 1_200_000,
  expenseByCategory: [
    {
      categoryId: 'sewa',
      name: 'Sewa',
      kind: 'fixed',
      amount: 3_500_000,
      allocated: null,
    },
    {
      categoryId: 'makan',
      name: 'Makan',
      kind: 'flexible',
      amount: 900_000,
      allocated: 800_000,
    },
    {
      categoryId: 'transport',
      name: 'Transport',
      kind: 'flexible',
      amount: 300_000,
      allocated: null,
    },
    {
      categoryId: 'hiburan',
      name: 'Hiburan',
      kind: 'flexible',
      amount: 0,
      allocated: 200_000,
    },
  ],
  days: { green: 12, yellow: 6, red: 3, tracked: 21, untracked: 0 },
  savings: { target: 1_000_000, achieved: 1_000_000 },
})
// Periode selesai (fixture): P 8 jt, T 3 jt, S 1,5 jt, F 3,5 jt, U 3,2 jt.
const NOVEMBER_REPORT = makeMonthlyReport({
  savings: { target: 1_500_000, achieved: 1_200_000 },
})

// Matcher testing-library menormalkan spasi; U+00A0 setelah `Rp` ikut menjadi spasi.
function rp(value: number) {
  return formatRupiah(value).replace(/\u00a0/g, ' ')
}

function monthlyBy(reports: Record<string, MonthlyReportDto>): Handler {
  return (config) => {
    const { periodStart } = config.params as { periodStart: string }

    return item(config, reports[periodStart])
  }
}

/** Server menjawab semua layar; rute lain gagal tanpa respons. */
function startServer(routes: Record<string, Handler> = {}) {
  const table: Record<string, Handler> = {
    'GET /reports/periods': (config) => item(config, PERIODS),
    'GET /reports/monthly': monthlyBy({
      '2026-12-01': DECEMBER_REPORT,
      '2026-11-01': NOVEMBER_REPORT,
    }),
    ...routes,
  }

  serve(
    new Proxy(table, {
      get: (target, key: string) => target[key] ?? networkError,
    }),
  )
}

function reportRequests() {
  return requests.filter((request) => request.url === '/reports/monthly')
}

function periodRequests() {
  return requests.filter((request) => request.url === '/reports/periods')
}

async function renderAt(path: string) {
  const router = getRouter()
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })

  router.update({ history: createMemoryHistory({ initialEntries: [path] }) })
  await act(async () => {
    render(
      <AuthProvider>
        <QueryClientProvider client={client}>
          <RouterProvider router={router} />
        </QueryClientProvider>
      </AuthProvider>,
    )
  })

  return router
}

function setOnline(online: boolean) {
  jest.spyOn(navigator, 'onLine', 'get').mockReturnValue(online)
  act(() => {
    onlineManager.setOnline(online)
    window.dispatchEvent(new Event(online ? 'online' : 'offline'))
  })
}

function region(name: string) {
  return within(screen.getByRole('region', { name }))
}

/** Nilai `<dd>` milik `<dt>` berlabel `term` di kartu Ringkasan. */
function summaryValue(term: string) {
  return region('Ringkasan')
    .getByText(term)
    .nextElementSibling?.textContent.replace(/\u00a0/g, ' ')
}

function categoryItem(name: string) {
  const listItem = region('Belanja per kategori').getByText(name).closest('li')

  if (!listItem) throw new Error(`Kategori ${name} tidak ada`)

  return within(listItem)
}

async function findSummary() {
  return screen.findByRole('region', { name: 'Ringkasan' })
}

/** Memberi waktu efek dan kueri yang (seharusnya tidak) berjalan. */
async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 50))
  })
}

describe('Laporan', () => {
  beforeEach(() => {
    authStore.getState().setSession(makeSession('access'))
  })

  afterEach(async () => {
    jest.restoreAllMocks()
    act(() => {
      onlineManager.setOnline(true)
      authStore.setState(defaultInitState)
    })
    await closeDb()
    await deleteDB(DB_NAME)
  })

  it('membuka periode terbaru (berjalan) dengan angka dari respons', async () => {
    startServer()
    await renderAt('/reports')
    await findSummary()

    expect(screen.getByRole('heading', { name: 'Laporan' })).toBeVisible()
    expect(screen.getByLabelText('Periode')).toHaveValue('2026-12-01')
    expect(
      screen.getByRole('option', { name: 'Desember 2026 · Berjalan' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('option', { name: 'November 2026' }),
    ).toBeInTheDocument()
    expect(
      screen.getByText('Periode berjalan: angkanya sementara sampai hari ini.'),
    ).toBeVisible()
    expect(reportRequests()).toHaveLength(1)
    expect(reportRequests()[0].params).toEqual({ periodStart: '2026-12-01' })

    expect(region('Ringkasan').getByText('Berjalan')).toBeVisible()
    expect(
      region('Ringkasan').getByText(/Periode ini masih berjalan/),
    ).toBeVisible()
    expect(summaryValue('Pemasukan')).toBe(rp(9_000_000))
    expect(summaryValue('Tagihan tetap')).toBe(rp(3_500_000))
    expect(summaryValue('Target tabungan')).toBe(rp(1_000_000))
    expect(summaryValue('Dana fleksibel')).toBe(rp(4_500_000))
    expect(summaryValue('Belanja fleksibel')).toBe(rp(1_200_000))
    expect(summaryValue('Sisa sampai hari ini')).toBe(rp(3_300_000))

    expect(
      region('Tabungan').getByTestId('savings-achieved'),
    ).toHaveTextContent(
      `Tercapai ${rp(1_000_000)} dari target ${rp(1_000_000)} (100%), sementara`,
    )
    expect(
      region('Tabungan').getByText('Target tabungan tercapai.'),
    ).toBeVisible()
    expect(
      region('Tabungan').getByText(/bukan saldo tabungan yang benar-benar/),
    ).toBeVisible()

    const days = region('Status harian')

    expect(days.getByText(/Dari 21 hari yang tercatat/)).toHaveTextContent(
      'hari ini belum dihitung',
    )
    expect(days.getByText('Hijau · Aman').nextElementSibling).toHaveTextContent(
      '12 hari',
    )
    expect(
      days.getByText('Kuning · Waspada').nextElementSibling,
    ).toHaveTextContent('6 hari')
    expect(
      days.getByText('Merah · Melewati batas').nextElementSibling,
    ).toHaveTextContent('3 hari')
    expect(days.queryByText(/belum tercatat/)).not.toBeInTheDocument()
  })

  it('kategori: urutan server, lewat jatah, dan jatah tanpa belanja', async () => {
    startServer()
    await renderAt('/reports')
    await findSummary()

    const items = region('Belanja per kategori').getAllByRole('listitem')

    expect(items.map((listItem) => listItem.textContent)).toEqual([
      expect.stringMatching(/^Sewa · Tetap/),
      expect.stringMatching(/^Makan · Fleksibel/),
      expect.stringMatching(/^Transport · Fleksibel/),
      expect.stringMatching(/^Hiburan · Fleksibel/),
    ])

    expect(categoryItem('Sewa').getByText(rp(3_500_000))).toBeVisible()
    expect(
      categoryItem('Sewa').getByText('74% dari total belanja'),
    ).toBeVisible()
    expect(categoryItem('Sewa').queryByText(/Jatah/)).not.toBeInTheDocument()

    expect(
      categoryItem('Makan').getByText(`Jatah ${rp(800_000)}`),
    ).toBeVisible()
    expect(
      categoryItem('Makan').getByText(`Lewat jatah ${rp(100_000)}`),
    ).toBeVisible()

    expect(
      categoryItem('Transport').queryByText(/Lewat jatah/),
    ).not.toBeInTheDocument()

    expect(categoryItem('Hiburan').getByText('Belum ada belanja')).toBeVisible()
    expect(
      categoryItem('Hiburan').getByText(`Jatah ${rp(200_000)}`),
    ).toBeVisible()
    expect(
      categoryItem('Hiburan').queryByText(/Lewat jatah/),
    ).not.toBeInTheDocument()
  })

  it('ganti periode: URL berubah dan semua angka berganti ke periode selesai', async () => {
    const user = userEvent.setup()

    startServer()

    const router = await renderAt('/reports')

    await findSummary()
    await user.selectOptions(screen.getByLabelText('Periode'), '2026-11-01')

    await waitFor(() => expect(summaryValue('Pemasukan')).toBe(rp(8_000_000)))
    expect(router.state.location.search).toEqual({ periode: '2026-11-01' })
    expect(reportRequests().at(-1)?.params).toEqual({
      periodStart: '2026-11-01',
    })

    expect(region('Ringkasan').getByText('Selesai')).toBeVisible()
    expect(
      region('Ringkasan').queryByText(/Periode ini masih berjalan/),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByText(
        'Periode berjalan: angkanya sementara sampai hari ini.',
      ),
    ).not.toBeInTheDocument()
    expect(summaryValue('Tagihan tetap')).toBe(rp(3_000_000))
    expect(summaryValue('Target tabungan')).toBe(rp(1_500_000))
    expect(summaryValue('Dana fleksibel')).toBe(rp(3_500_000))
    expect(summaryValue('Belanja fleksibel')).toBe(rp(3_200_000))
    expect(summaryValue('Sisa dana fleksibel')).toBe(rp(300_000))
    expect(
      region('Tabungan').getByTestId('savings-achieved'),
    ).toHaveTextContent(
      `Tercapai ${rp(1_200_000)} dari target ${rp(1_500_000)} (80%)`,
    )
    expect(
      region('Tabungan').getByTestId('savings-achieved'),
    ).not.toHaveTextContent('sementara')
    expect(
      region('Tabungan').getByText(`Kurang ${rp(300_000)} dari target.`),
    ).toBeVisible()
    expect(
      region('Belanja per kategori').queryByText('Sewa'),
    ).not.toBeInTheDocument()
    expect(categoryItem('Makan').getByText(rp(2_000_000))).toBeVisible()

    const days = region('Status harian')

    expect(days.getByText('Dari 28 hari yang tercatat.')).toBeVisible()
    expect(days.getByText('Hijau · Aman').nextElementSibling).toHaveTextContent(
      '20 hari',
    )
    expect(
      days.getByText(
        'Ada 2 hari yang statusnya belum tercatat, jadi tidak ikut dihitung di sini.',
      ),
    ).toBeVisible()
  })

  it('periode di URL bertahan saat dimuat ulang dan saat kembali dari layar lain', async () => {
    startServer()

    const router = await renderAt('/reports?periode=2026-11-01')

    await findSummary()
    expect(screen.getByLabelText('Periode')).toHaveValue('2026-11-01')
    expect(summaryValue('Pemasukan')).toBe(rp(8_000_000))
    // Periode langsung dari URL: tidak ada laporan periode lain yang diminta.
    expect(reportRequests().map((request) => request.params)).toEqual([
      { periodStart: '2026-11-01' },
    ])

    await act(async () => {
      await router.navigate({ to: '/recurring' })
    })
    await screen.findByRole('heading', { name: 'Transaksi berulang' })
    await act(async () => {
      router.history.back()
    })

    await waitFor(() => expect(summaryValue('Pemasukan')).toBe(rp(8_000_000)))
    expect(screen.getByLabelText('Periode')).toHaveValue('2026-11-01')
    expect(router.state.location.search).toEqual({ periode: '2026-11-01' })
  })

  it.each(['/reports?periode=2025-01-01', '/reports?periode=bukan-tanggal'])(
    'periode yang tidak ada di daftar (%s) → periode terbaru',
    async (path) => {
      startServer()

      const router = await renderAt(path)

      await findSummary()
      expect(screen.getByLabelText('Periode')).toHaveValue('2026-12-01')
      expect(summaryValue('Pemasukan')).toBe(rp(9_000_000))
      await waitFor(() => expect(router.state.location.search).toEqual({}))
      expect(reportRequests().map((request) => request.params)).toEqual([
        { periodStart: '2026-12-01' },
      ])
    },
  )

  it('dana fleksibel negatif dan belanja lewat dana tampil dengan tanda kata', async () => {
    startServer({
      'GET /reports/monthly': (config) =>
        item(
          config,
          makeMonthlyReport({
            ...DECEMBER_REPORT,
            income: 4_000_000,
            fixedTotal: 3_500_000,
            savingsTarget: 1_000_000,
            flexibleFund: -500_000,
            flexibleSpent: 200_000,
            savings: { target: 1_000_000, achieved: 300_000 },
          }),
        ),
    })
    await renderAt('/reports')
    await findSummary()

    expect(summaryValue('Dana fleksibel')).toBe(rp(-500_000))
    expect(summaryValue('Lewat dari dana fleksibel')).toBe(rp(700_000))
    expect(
      region('Ringkasan').getByText(
        'Dana fleksibel minus: pemasukan belum cukup untuk tagihan tetap dan target tabungan.',
      ),
    ).toBeVisible()
  })

  it('tanpa target tabungan, tanpa belanja, dan tanpa hari tercatat: kalimat sendiri', async () => {
    startServer({
      'GET /reports/monthly': (config) =>
        item(
          config,
          makeMonthlyReport({
            ...DECEMBER_REPORT,
            savingsTarget: 0,
            flexibleSpent: 0,
            expenseByCategory: [],
            days: { green: 0, yellow: 0, red: 0, tracked: 0, untracked: 2 },
            savings: { target: 0, achieved: 0 },
          }),
        ),
    })
    await renderAt('/reports')
    await findSummary()

    expect(
      region('Tabungan').getByText(
        'Kamu tidak memasang target tabungan untuk periode ini.',
      ),
    ).toBeVisible()
    expect(
      region('Tabungan').queryByTestId('savings-achieved'),
    ).not.toBeInTheDocument()
    expect(
      region('Belanja per kategori').getByText(
        'Belum ada belanja di periode ini.',
      ),
    ).toBeVisible()

    const days = region('Status harian')

    expect(
      days.getByText(/Belum ada hari yang bisa dihitung di periode ini/),
    ).toBeVisible()
    expect(days.queryByText(/Hijau/)).not.toBeInTheDocument()
    expect(
      days.getByText(/Ada 2 hari yang statusnya belum tercatat/),
    ).toBeVisible()
  })

  describe('belum ada pemasukan → ajakan mengisi, bukan error', () => {
    it('daftar periode kosong', async () => {
      startServer({ 'GET /reports/periods': (config) => item(config, []) })
      await renderAt('/reports')

      expect(
        await screen.findByRole('heading', { name: 'Belum ada laporan' }),
      ).toBeVisible()
      expect(
        screen.getByRole('link', { name: 'Isi pemasukan' }),
      ).toHaveAttribute('href', '/onboarding')
      expect(screen.queryByLabelText('Periode')).not.toBeInTheDocument()
      expect(
        screen.queryByRole('button', { name: 'Unduh CSV' }),
      ).not.toBeInTheDocument()
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      expect(reportRequests()).toHaveLength(0)
    })

    it.each([
      ['budgetNotFound', 404],
      ['incomeRequired', 400],
    ])('laporan menjawab %s', async (code, status) => {
      startServer({
        'GET /reports/monthly': (config) => httpError(config, status, [code]),
      })
      await renderAt('/reports')

      expect(
        await screen.findByRole('heading', { name: 'Belum ada laporan' }),
      ).toBeVisible()
      expect(
        screen.getByRole('link', { name: 'Isi pemasukan' }),
      ).toHaveAttribute('href', '/onboarding')
      expect(
        screen.queryByText('Laporan belum bisa dimuat'),
      ).not.toBeInTheDocument()
    })
  })

  describe('offline', () => {
    it('dibuka offline: pesan butuh koneksi tanpa angka, tanpa request', async () => {
      startServer()
      setOnline(false)
      await renderAt('/reports')

      expect(
        await screen.findByRole('heading', {
          name: 'Laporan butuh koneksi internet',
        }),
      ).toBeVisible()
      await settle()
      expect(screen.queryByText(/Rp/)).not.toBeInTheDocument()
      expect(periodRequests()).toHaveLength(0)
      expect(reportRequests()).toHaveLength(0)
    })

    it('putus setelah dimuat: angka diberi keterangan belum diperbarui, unduh dinonaktifkan; tersambung lagi → diambil ulang', async () => {
      startServer()
      await renderAt('/reports')
      await findSummary()

      setOnline(false)

      expect(
        screen.getByText(/Kamu sedang offline. Angka di bawah hasil terakhir/),
      ).toBeVisible()
      expect(summaryValue('Pemasukan')).toBe(rp(9_000_000))
      expect(screen.getByRole('button', { name: 'Unduh CSV' })).toBeDisabled()
      expect(
        screen.getByRole('button', { name: 'Unduh CSV' }),
      ).toHaveAccessibleDescription('Unduh butuh koneksi internet.')

      setOnline(true)

      await waitFor(() => expect(reportRequests()).toHaveLength(2))
      expect(screen.queryByText(/Kamu sedang offline/)).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Unduh CSV' })).toBeEnabled()
    })

    it('periode lain dipilih saat offline: pesan butuh koneksi, bukan angka periode sebelumnya', async () => {
      const user = userEvent.setup()

      startServer()
      await renderAt('/reports')
      await findSummary()

      setOnline(false)
      await user.selectOptions(screen.getByLabelText('Periode'), '2026-11-01')

      expect(
        await screen.findByRole('heading', {
          name: 'Laporan butuh koneksi internet',
        }),
      ).toBeVisible()
      expect(
        screen.queryByRole('region', { name: 'Ringkasan' }),
      ).not.toBeInTheDocument()
    })
  })

  describe('gagal lalu coba lagi', () => {
    it('daftar periode gagal dimuat', async () => {
      const user = userEvent.setup()
      let fail = true

      startServer({
        'GET /reports/periods': (config) =>
          fail ? networkError(config) : item(config, PERIODS),
      })
      await renderAt('/reports')

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Laporan belum bisa dimuat',
      )

      fail = false
      await user.click(screen.getByRole('button', { name: 'Coba lagi' }))

      await findSummary()
      expect(summaryValue('Pemasukan')).toBe(rp(9_000_000))
    })

    it('laporan periode gagal dimuat', async () => {
      const user = userEvent.setup()
      let fail = true

      startServer({
        'GET /reports/monthly': (config) =>
          fail ? httpError(config, 500) : item(config, DECEMBER_REPORT),
      })
      await renderAt('/reports')

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Laporan belum bisa dimuat',
      )
      expect(screen.getByLabelText('Periode')).toBeVisible()

      fail = false
      await user.click(screen.getByRole('button', { name: 'Coba lagi' }))

      await findSummary()
      expect(summaryValue('Pemasukan')).toBe(rp(9_000_000))
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })
  })

  describe('unduh CSV', () => {
    const original = {
      create: URL.createObjectURL,
      revoke: URL.revokeObjectURL,
    }
    let downloads: string[]

    beforeEach(() => {
      downloads = []
      URL.createObjectURL = () => 'blob:unduhan'
      URL.revokeObjectURL = () => undefined
      jest
        .spyOn(HTMLAnchorElement.prototype, 'click')
        .mockImplementation(function (this: HTMLAnchorElement) {
          downloads.push(this.download)
        })
    })

    afterEach(() => {
      URL.createObjectURL = original.create
      URL.revokeObjectURL = original.revoke
    })

    function csvRequests() {
      return requests.filter(
        (request) => request.url === '/exports/transactions.csv',
      )
    }

    it('memakai rentang periode terpilih dan menampilkan keadaan mengunduh', async () => {
      const user = userEvent.setup()
      const response = deferred<Reply>()

      startServer({ 'GET /exports/transactions.csv': () => response.promise })
      await renderAt('/reports?periode=2026-11-01')
      await findSummary()

      const download = region('Unduh transaksi')

      expect(
        download.getByText(
          /Semua transaksi November 2026 \(1 Nov 2026 – 30 Nov 2026\)/,
        ),
      ).toBeVisible()

      await user.click(download.getByRole('button', { name: 'Unduh CSV' }))

      expect(
        download.getByRole('button', { name: 'Mengunduh…' }),
      ).toBeDisabled()
      expect(csvRequests()[0].params).toEqual({
        from: '2026-11-01',
        to: '2026-11-30',
      })

      await act(async () => {
        response.resolve(ok(csvRequests()[0], bytes('tanggal\r\n')))
      })

      expect(
        await download.findByText(
          'Berkas transaksi-2026-11-01-2026-11-30.csv sudah diunduh.',
        ),
      ).toBeVisible()
      expect(downloads).toEqual(['transaksi-2026-11-01-2026-11-30.csv'])
      expect(download.getByRole('button', { name: 'Unduh CSV' })).toBeEnabled()
    })

    it('ganti periode mengganti rentang unduhan', async () => {
      const user = userEvent.setup()

      startServer({
        'GET /exports/transactions.csv': (config) =>
          ok(config, bytes('tanggal\r\n')),
      })
      await renderAt('/reports?periode=2026-11-01')
      await findSummary()
      await user.selectOptions(screen.getByLabelText('Periode'), '2026-12-01')
      await waitFor(() => expect(summaryValue('Pemasukan')).toBe(rp(9_000_000)))

      await user.click(screen.getByRole('button', { name: 'Unduh CSV' }))

      await waitFor(() =>
        expect(downloads).toEqual(['transaksi-2026-12-01-2026-12-31.csv']),
      )
      expect(csvRequests()[0].params).toEqual({
        from: '2026-12-01',
        to: '2026-12-31',
      })
    })

    it.each([
      [
        'terlalu besar',
        'exportTooLarge',
        null,
        'Transaksi periode ini terlalu banyak untuk diunduh sekaligus (lebih dari 50.000 baris).',
      ],
      [
        'rentang tidak valid',
        'dateRangeInvalid',
        'to',
        errorMessages.dateRangeInvalid,
      ],
    ])(
      'gagal (%s): pesan error, tidak ada berkas',
      async (_, code, attr, message) => {
        const user = userEvent.setup()

        startServer({
          'GET /exports/transactions.csv': (config) =>
            binaryError(config, 400, [{ code, attr }]),
        })
        await renderAt('/reports')
        await findSummary()

        await user.click(screen.getByRole('button', { name: 'Unduh CSV' }))

        const alert = await region('Unduh transaksi').findByRole('alert')

        expect(alert).toHaveTextContent(`Berkas belum terunduh. ${message}`)
        expect(downloads).toEqual([])
      },
    )

    it('gagal jaringan lalu coba unduh lagi berhasil', async () => {
      const user = userEvent.setup()
      let fail = true

      startServer({
        'GET /exports/transactions.csv': (config) =>
          fail ? networkError(config) : ok(config, bytes('tanggal\r\n')),
      })
      await renderAt('/reports')
      await findSummary()

      await user.click(screen.getByRole('button', { name: 'Unduh CSV' }))
      expect(
        await region('Unduh transaksi').findByRole('alert'),
      ).toHaveTextContent('Berkas belum terunduh.')

      fail = false
      await user.click(screen.getByRole('button', { name: 'Unduh CSV' }))

      await waitFor(() =>
        expect(downloads).toEqual(['transaksi-2026-12-01-2026-12-31.csv']),
      )
      expect(
        region('Unduh transaksi').queryByRole('alert'),
      ).not.toBeInTheDocument()
    })
  })

  it('setelah sinkron selesai, periode dan laporan diambil ulang dengan angka baru', async () => {
    let report = DECEMBER_REPORT

    startServer({
      'GET /reports/monthly': (config) => item(config, report),
    })
    await renderAt('/reports')
    await findSummary()
    expect(periodRequests()).toHaveLength(1)

    report = { ...DECEMBER_REPORT, flexibleSpent: 1_500_000 }
    await act(async () => {
      await markSynced(new Date('2026-12-23T05:00:00.000Z'))
    })

    await waitFor(() =>
      expect(summaryValue('Belanja fleksibel')).toBe(rp(1_500_000)),
    )
    expect(summaryValue('Sisa sampai hari ini')).toBe(rp(3_000_000))
    expect(periodRequests()).toHaveLength(2)
  })

  it('catatan yang belum tersinkron: jumlahnya diberitahukan', async () => {
    for (const id of ['tx-1', 'tx-2']) {
      await enqueue({
        entity: 'transaction',
        id,
        baseVersion: null,
        data: makeTransactionInput(),
      })
    }

    startServer()
    await renderAt('/reports')
    await findSummary()

    expect(
      await screen.findByText(
        '2 catatan di perangkat ini belum tersinkron, jadi belum dihitung di laporan maupun berkas CSV. Angka diperbarui otomatis setelah tersinkron.',
      ),
    ).toBeVisible()
  })

  it('semua tersinkron: tanpa pemberitahuan catatan', async () => {
    startServer()
    await renderAt('/reports')
    await findSummary()
    await settle()

    expect(screen.queryByText(/belum tersinkron/)).not.toBeInTheDocument()
  })
})
