import '../../lib/db/structured-clone'
import 'fake-indexeddb/auto'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  act,
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { InternalAxiosRequestConfig } from 'axios'
import { deleteDB } from 'idb'
import type { ComponentType } from 'react'

import { AuthProvider } from '#/lib/auth/context'
import { authStore, defaultInitState } from '#/lib/auth/store'
import { closeDb } from '#/lib/db/database'
import { BUDGET_CURRENT_KEY, DB_NAME } from '#/lib/db/schema'
import { kvSet, put } from '#/lib/db/stores'
import { Route } from '#/routes/(authenticated)/budget/index'
import type { BudgetDto } from '#/types/api/budget'
import type { CategoryDto } from '#/types/api/category'
import type { GoalDto } from '#/types/api/goal'

import { makeSession } from '../../lib/auth/fixtures'
import {
  httpError,
  item,
  makeBudget,
  networkError,
  ok,
  requests,
  serve,
} from '../../lib/budgets/fixtures'
import { makeCategory } from '../../lib/categories/fixtures'
import { makeTransaction } from '../../lib/db/fixtures'
import { makeGoal } from '../../lib/goals/fixtures'

// 10 Nov 2026 di Asia/Jakarta: periode 1–30 Nov, N = 21.
jest.mock('#/shared/budget-engine/budget-engine', () => ({
  ...jest.requireActual<object>('#/shared/budget-engine/budget-engine'),
  toLocalDate: () => '2026-11-10',
}))

const Page = Route.options.component as ComponentType

let client: QueryClient

const makan = makeCategory({ id: 'makan', name: 'Makan' })
const hiburan = makeCategory({ id: 'hiburan', name: 'Hiburan' })
const transport = makeCategory({ id: 'transport', name: 'Transport' })
const sewa = makeCategory({ id: 'sewa', name: 'Sewa', kind: 'fixed' })
const categories = [makan, hiburan, transport, sewa]

type Overrides = {
  budget?: BudgetDto | null
  categories?: CategoryDto[]
  goals?: GoalDto[]
  routes?: Parameters<typeof serve>[0]
}

function list(config: InternalAxiosRequestConfig, data: unknown[]) {
  return ok(config, {
    data,
    meta: { page: 1, totalPage: 1, totalData: data.length },
  })
}

function setupServer({
  budget = makeBudget(),
  categories: cats = categories,
  goals = [],
  routes = {},
}: Overrides = {}) {
  serve({
    'GET /budgets/current': (config) => item(config, budget),
    'GET /categories': (config) => list(config, cats),
    'GET /goals': (config) => list(config, goals),
    ...routes,
  })
}

function attrError(
  config: InternalAxiosRequestConfig,
  code: string,
  attr: string | null,
) {
  const error = httpError(config, 400, [code])

  const data: unknown = error.response?.data

  if (
    typeof data === 'object' &&
    data !== null &&
    'errors' in data &&
    Array.isArray(data.errors)
  ) {
    data.errors[0].attr = attr
  }

  return error
}

function renderPage() {
  client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })

  return render(
    <AuthProvider>
      <QueryClientProvider client={client}>
        <Page />
      </QueryClientProvider>
    </AuthProvider>,
  )
}

function bodies(method: string) {
  return requests
    .filter((request) => request.method === method)
    .map((request) => JSON.parse(request.data as string) as unknown)
}

function setOnline(value: boolean) {
  jest.spyOn(navigator, 'onLine', 'get').mockReturnValue(value)
  act(() => {
    window.dispatchEvent(new Event(value ? 'online' : 'offline'))
  })
}

function row(name: RegExp | string) {
  return screen.findByRole('button', { name })
}

describe('halaman anggaran', () => {
  beforeEach(() => {
    authStore.setState(defaultInitState)
    authStore.getState().setSession(makeSession('access'))
  })

  afterEach(async () => {
    // Halaman memuat empat query dan tiap tes hanya menunggu sebagian. Tunggu
    // semuanya selesai sebelum IndexedDB ditutup, kalau tidak query yatim
    // membukanya lagi dan menahan `deleteDB`.
    await waitFor(() => {
      expect(client.isFetching() + client.isMutating()).toBe(0)
    })
    cleanup()
    jest.restoreAllMocks()
    await closeDb()
    await deleteDB(DB_NAME)
  })

  describe('ringkasan', () => {
    it('F dari server dan B_h hanya dari pengeluaran fleksibel periode ini', async () => {
      await put(
        'transactions',
        makeTransaction({
          id: 'tx-makan',
          categoryId: 'makan',
          amount: 100_000,
          occurredOn: '2026-11-05',
        }),
      )
      await put(
        'transactions',
        makeTransaction({
          id: 'tx-sewa',
          categoryId: 'sewa',
          amount: 3_000_000,
          occurredOn: '2026-11-05',
        }),
      )
      setupServer()
      renderPage()

      expect(screen.getByRole('status')).toHaveTextContent('Memuat anggaran')
      expect(await screen.findByTestId('daily-limit-value')).toHaveTextContent(
        /Rp\s161\.904/,
      )
      expect(screen.getByTestId('flexible-fund-value')).toHaveTextContent(
        /Rp\s3\.500\.000/,
      )
      expect(screen.getByText(/1 Nov – 30 Nov 2026 · 30 hari/)).toBeVisible()
      expect(screen.queryByText('Periode transisi')).toBeNull()
      expect(screen.queryByText('Periode berikutnya')).toBeNull()
    })

    it('periode lebih pendek dari periode alami ditandai transisi', async () => {
      setupServer({
        budget: makeBudget({
          periodStart: '2026-11-08',
          periodEnd: '2026-11-30',
          totalDays: 23,
        }),
      })
      renderPage()

      expect(await screen.findByText('Periode transisi')).toBeVisible()
      expect(screen.getByText(/jadi periode ini 23 hari/)).toBeVisible()
    })

    it('belum ada anggaran: ajakan isi pemasukan yang membuat periode', async () => {
      const user = userEvent.setup()
      const created = makeBudget({
        income: 5_000_000,
        fixedTotal: 0,
        fixedItems: [],
        savingsTarget: 0,
        primaryGoalId: null,
        flexibleFund: 5_000_000,
      })

      setupServer({
        budget: null,
        routes: { 'PUT /budgets/current': (config) => item(config, created) },
      })
      renderPage()

      await user.click(
        await screen.findByRole('button', { name: 'Isi pemasukan' }),
      )
      await user.type(
        await screen.findByLabelText('Pemasukan bulanan'),
        '5000000',
      )
      await user.click(screen.getByRole('button', { name: 'Simpan' }))

      expect(
        await screen.findByRole('heading', { name: 'Amplop' }),
      ).toBeVisible()
      expect(bodies('put')).toEqual([{ income: 5_000_000 }])
    })

    it('gagal memuat: pesan dan coba lagi', async () => {
      const user = userEvent.setup()
      let fail = true

      setupServer({
        routes: {
          'GET /budgets/current': (config) =>
            fail ? httpError(config, 500) : item(config, makeBudget()),
        },
      })
      renderPage()

      expect(
        await screen.findByRole('heading', {
          name: 'Anggaran tidak bisa dimuat',
        }),
      ).toBeVisible()

      fail = false
      await user.click(screen.getByRole('button', { name: 'Coba lagi' }))

      expect(await screen.findByTestId('daily-limit-value')).toBeVisible()
    })
  })

  describe('periode ini', () => {
    it('mengubah pemasukan mengirim hanya income dan memperbarui F', async () => {
      const user = userEvent.setup()

      setupServer({
        routes: {
          'PUT /budgets/current': (config) =>
            item(
              config,
              makeBudget({
                income: 9_000_000,
                flexibleFund: 4_500_000,
                maxRealistic: 6_000_000,
              }),
            ),
        },
      })
      renderPage()

      await user.click(await row(/^Pemasukan/))

      const dialog = await screen.findByRole('dialog', {
        name: 'Ubah pemasukan',
      })
      const field = within(dialog).getByLabelText('Pemasukan bulanan')

      await user.clear(field)
      await user.type(field, '9000000')
      await user.click(within(dialog).getByRole('button', { name: 'Simpan' }))

      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
      expect(bodies('put')).toEqual([{ income: 9_000_000 }])
      expect(screen.getByTestId('flexible-fund-value')).toHaveTextContent(
        /Rp\s4\.500\.000/,
      )
    })

    it('pemasukan kosong ditolak di klien; tanpa perubahan tidak memanggil API', async () => {
      const user = userEvent.setup()

      setupServer()
      renderPage()

      await user.click(await row(/^Pemasukan/))

      let dialog = await screen.findByRole('dialog', { name: 'Ubah pemasukan' })

      await user.clear(within(dialog).getByLabelText('Pemasukan bulanan'))
      await user.click(within(dialog).getByRole('button', { name: 'Simpan' }))

      expect(
        within(dialog).getByText('Isi pemasukan bulanan, boleh Rp 0.'),
      ).toBeVisible()
      await user.click(within(dialog).getByRole('button', { name: 'Batal' }))

      await user.click(await row(/^Pemasukan/))
      dialog = await screen.findByRole('dialog', { name: 'Ubah pemasukan' })
      await user.click(within(dialog).getByRole('button', { name: 'Simpan' }))

      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
      expect(bodies('put')).toEqual([])
    })

    it('mengubah tagihan mengirim seluruh daftar; galat server per butir tampil di barisnya', async () => {
      const user = userEvent.setup()
      let reject = true

      setupServer({
        routes: {
          'PUT /budgets/current': (config) =>
            reject
              ? attrError(config, 'max', 'fixedItems[0].amount')
              : item(
                  config,
                  makeBudget({
                    fixedTotal: 3_500_000,
                    fixedItems: [
                      {
                        id: 'fx-1',
                        name: 'Sewa',
                        amount: 3_500_000,
                        categoryId: null,
                        dueDay: 1,
                      },
                    ],
                    flexibleFund: 3_000_000,
                  }),
                ),
        },
      })
      renderPage()

      await user.click(await row(/^Tagihan tetap/))

      const dialog = await screen.findByRole('dialog', {
        name: 'Ubah tagihan tetap',
      })
      const amount = within(dialog).getByLabelText('Nominal 1')

      await user.clear(amount)
      await user.type(amount, '3500000')
      await user.click(within(dialog).getByRole('button', { name: 'Simpan' }))

      expect(
        await within(dialog).findByText('Nilai terlalu besar.'),
      ).toBeVisible()
      expect(within(dialog).getByLabelText('Nominal 1')).toBeInvalid()

      reject = false
      await user.click(within(dialog).getByRole('button', { name: 'Simpan' }))

      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
      expect(bodies('put')[1]).toEqual({
        fixedItems: [
          { name: 'Sewa', amount: 3_500_000, categoryId: null, dueDay: 1 },
        ],
      })
      expect(screen.getByTestId('flexible-fund-value')).toHaveTextContent(
        /Rp\s3\.000\.000/,
      )
    })

    it('tagihan tanpa nama ditolak di klien', async () => {
      const user = userEvent.setup()

      setupServer()
      renderPage()

      await user.click(await row(/^Tagihan tetap/))

      const dialog = await screen.findByRole('dialog', {
        name: 'Ubah tagihan tetap',
      })

      await user.clear(within(dialog).getByLabelText('Nama tagihan 1'))
      await user.click(within(dialog).getByRole('button', { name: 'Simpan' }))

      expect(
        await within(dialog).findByText('Nama tagihan wajib diisi.'),
      ).toBeVisible()
      expect(bodies('put')).toEqual([])
    })

    it('S melebihi sisa pemasukan memunculkan peringatan dengan batas realistis', async () => {
      setupServer({
        budget: makeBudget({
          savingsRejected: true,
          maxRealistic: 5_000_000,
          flexibleFund: -500_000,
        }),
      })
      renderPage()

      expect(
        await screen.findByText(/Target tabungan melebihi sisa pemasukan/),
      ).toHaveTextContent(/maksimal Rp\s5\.000\.000 per bulan/)
    })
  })

  describe('amplop', () => {
    it('daftar kategori fleksibel dengan jatah, sisa dana, dan tanpa kategori tetap', async () => {
      setupServer({
        budget: makeBudget({
          allocations: [{ categoryId: 'makan', amount: 1_000_000 }],
          allocationTotal: 1_000_000,
        }),
      })
      renderPage()

      expect(await row(/^Makan/)).toHaveTextContent(/Rp\s1\.000\.000/)
      expect(await row(/^Hiburan/)).toHaveTextContent('Belum diatur')
      expect(screen.queryByRole('button', { name: /^Sewa/ })).toBeNull()

      const summary = screen
        .getByText('Sudah dijatah')
        .closest('dl') as HTMLElement

      expect(summary).toHaveTextContent(/Belum dijatah\s*Rp\s2\.500\.000/)
      expect(screen.queryByText(/Total jatah melebihi/)).toBeNull()
    })

    it('terpakai dan sisa per amplop; tanpa amplop habis tidak ada peringatan', async () => {
      await put(
        'transactions',
        makeTransaction({
          id: 'tx-makan',
          categoryId: 'makan',
          amount: 400_000,
          occurredOn: '2026-11-05',
        }),
      )
      setupServer({
        budget: makeBudget({
          allocations: [{ categoryId: 'makan', amount: 1_000_000 }],
          allocationTotal: 1_000_000,
        }),
      })
      renderPage()

      const makanRow = await row(/^Makan/)

      await waitFor(() =>
        expect(makanRow).toHaveTextContent(
          /Terpakai Rp\s400\.000 · Sisa Rp\s600\.000/,
        ),
      )
      expect(makanRow).not.toHaveTextContent('Jatah habis')
      // Tanpa jatah: tidak ada pemakaian amplop.
      expect(await row(/^Hiburan/)).not.toHaveTextContent('Terpakai')
      expect(screen.queryByText(/sudah habis/)).toBeNull()
    })

    it('jatah habis (tepat dan lebih): badge dan peringatan, jatah tetap bisa diubah', async () => {
      const user = userEvent.setup()

      await put(
        'transactions',
        makeTransaction({
          id: 'tx-makan',
          categoryId: 'makan',
          amount: 1_000_000,
          occurredOn: '2026-11-05',
        }),
      )
      await put(
        'transactions',
        makeTransaction({
          id: 'tx-hiburan',
          categoryId: 'hiburan',
          source: 'recurring',
          amount: 250_000,
          occurredOn: '2026-11-10',
        }),
      )
      // Penyesuaian saldo tidak memakai jatah.
      await put(
        'transactions',
        makeTransaction({
          id: 'tx-transport',
          categoryId: 'transport',
          source: 'adjustment',
          amount: 900_000,
          occurredOn: '2026-11-06',
        }),
      )
      setupServer({
        budget: makeBudget({
          allocations: [
            { categoryId: 'makan', amount: 1_000_000 },
            { categoryId: 'hiburan', amount: 200_000 },
            { categoryId: 'transport', amount: 300_000 },
          ],
          allocationTotal: 1_500_000,
        }),
      })
      renderPage()

      const warning = await screen.findByText(/sudah\s+habis/)

      expect(warning).toHaveTextContent(
        'Jatah Hiburan dan Makan sudah habis. Kamu tetap bisa mencatat pengeluaran.',
      )

      const makanRow = await row(/^Makan/)
      const hiburanRow = await row(/^Hiburan/)
      const transportRow = await row(/^Transport/)

      expect(makanRow).toHaveTextContent(/Sisa Rp\s0/)
      expect(within(makanRow).getByText('Jatah habis')).toBeVisible()
      expect(hiburanRow).toHaveTextContent(/Lebih Rp\s50\.000/)
      expect(within(hiburanRow).getByText('Jatah habis')).toBeVisible()
      expect(transportRow).toHaveTextContent(/Terpakai Rp\s0 · Sisa/)
      expect(transportRow).not.toHaveTextContent('Jatah habis')

      // Tidak memblokir apa pun: jatah tetap bisa diatur dan dipindahkan.
      expect(
        screen.getByRole('button', { name: 'Pindahkan jatah' }),
      ).toBeEnabled()
      await user.click(makanRow)
      expect(
        await screen.findByRole('dialog', { name: 'Jatah Makan' }),
      ).toBeVisible()
    })

    it('mengatur jatah mengirim amount dan memperbarui daftar dari respons', async () => {
      const user = userEvent.setup()

      setupServer({
        routes: {
          'PUT /budgets/current/allocations/makan': (config) =>
            item(
              config,
              makeBudget({
                allocations: [{ categoryId: 'makan', amount: 1_200_000 }],
                allocationTotal: 1_200_000,
              }),
            ),
        },
      })
      renderPage()

      await user.click(await row(/^Makan/))

      const dialog = await screen.findByRole('dialog', { name: 'Jatah Makan' })

      await user.type(
        within(dialog).getByLabelText('Jatah periode ini'),
        '1200000',
      )
      await user.click(within(dialog).getByRole('button', { name: 'Simpan' }))

      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
      expect(bodies('put')).toEqual([{ amount: 1_200_000 }])
      expect(await row(/^Makan/)).toHaveTextContent(/Rp\s1\.200\.000/)
    })

    it('jatah melebihi F ditolak di klien dengan batas; tepat di batas diterima', async () => {
      const user = userEvent.setup()

      setupServer({
        budget: makeBudget({
          allocations: [{ categoryId: 'hiburan', amount: 500_000 }],
          allocationTotal: 500_000,
        }),
        routes: {
          'PUT /budgets/current/allocations/makan': (config) =>
            item(config, makeBudget()),
        },
      })
      renderPage()

      await user.click(await row(/^Makan/))

      const dialog = await screen.findByRole('dialog', { name: 'Jatah Makan' })
      const field = within(dialog).getByLabelText('Jatah periode ini')

      expect(
        within(dialog).getByText(/Bisa dijatah sampai Rp\s3\.000\.000/),
      ).toBeVisible()
      await user.type(field, '3000001')
      await user.click(within(dialog).getByRole('button', { name: 'Simpan' }))

      expect(
        await within(dialog).findByText(
          /Maksimal Rp\s3\.000\.000 untuk kategori ini/,
        ),
      ).toBeVisible()
      expect(field).toBeInvalid()
      expect(bodies('put')).toEqual([])

      await user.clear(field)
      await user.type(field, '3000000')
      await user.click(within(dialog).getByRole('button', { name: 'Simpan' }))

      await waitFor(() =>
        expect(bodies('put')).toEqual([{ amount: 3_000_000 }]),
      )
    })

    it('allocationExceedsFund dari server (data usang) tampil di isian jatah', async () => {
      const user = userEvent.setup()

      setupServer({
        routes: {
          'PUT /budgets/current/allocations/makan': (config) =>
            attrError(config, 'allocationExceedsFund', 'amount'),
        },
      })
      renderPage()

      await user.click(await row(/^Makan/))

      const dialog = await screen.findByRole('dialog', { name: 'Jatah Makan' })

      await user.type(
        within(dialog).getByLabelText('Jatah periode ini'),
        '1000',
      )
      await user.click(within(dialog).getByRole('button', { name: 'Simpan' }))

      expect(
        await within(dialog).findByText(/Jatah melebihi dana fleksibel/),
      ).toBeVisible()
      expect(within(dialog).getByLabelText('Jatah periode ini')).toBeInvalid()
      // Sheet tetap terbuka agar pengguna bisa memperbaiki.
      expect(screen.getByRole('dialog')).toBeVisible()
    })

    it('hapus jatah mengirim amount null', async () => {
      const user = userEvent.setup()

      setupServer({
        budget: makeBudget({
          allocations: [{ categoryId: 'makan', amount: 1_000_000 }],
          allocationTotal: 1_000_000,
        }),
        routes: {
          'PUT /budgets/current/allocations/makan': (config) =>
            item(config, makeBudget()),
        },
      })
      renderPage()

      await user.click(await row(/^Makan/))
      await user.click(
        within(await screen.findByRole('dialog')).getByRole('button', {
          name: 'Hapus jatah',
        }),
      )

      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
      expect(bodies('put')).toEqual([{ amount: null }])
      expect(await row(/^Makan/)).toHaveTextContent('Belum diatur')
    })

    it('overAllocated: peringatan tanpa memblokir; menurunkan jatah tetap boleh', async () => {
      const user = userEvent.setup()

      setupServer({
        budget: makeBudget({
          income: 6_000_000,
          flexibleFund: 1_500_000,
          allocations: [
            { categoryId: 'makan', amount: 1_500_000 },
            { categoryId: 'hiburan', amount: 500_000 },
          ],
          allocationTotal: 2_000_000,
          overAllocated: true,
        }),
        routes: {
          'PUT /budgets/current/allocations/makan': (config) =>
            item(
              config,
              makeBudget({
                flexibleFund: 1_500_000,
                allocations: [
                  { categoryId: 'makan', amount: 1_000_000 },
                  { categoryId: 'hiburan', amount: 500_000 },
                ],
                allocationTotal: 1_500_000,
              }),
            ),
        },
      })
      renderPage()

      const warning = await screen.findByText(
        /Total jatah melebihi dana fleksibel/,
      )

      expect(warning).toHaveTextContent(/Rp\s500\.000/)
      expect(warning).toHaveTextContent('tetap bisa mencatat')
      expect(screen.getByText('Kelebihan')).toBeVisible()

      await user.click(await row(/^Makan/))

      const dialog = await screen.findByRole('dialog', { name: 'Jatah Makan' })
      const field = within(dialog).getByLabelText('Jatah periode ini')

      // Menaikkan melewati jatah sekarang ditolak, menurunkan diterima.
      await user.clear(field)
      await user.type(field, '1500001')
      await user.click(within(dialog).getByRole('button', { name: 'Simpan' }))
      expect(
        await within(dialog).findByText(/Maksimal Rp\s1\.500\.000/),
      ).toBeVisible()

      await user.clear(field)
      await user.type(field, '1000000')
      await user.click(within(dialog).getByRole('button', { name: 'Simpan' }))

      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
      expect(bodies('put')).toEqual([{ amount: 1_000_000 }])
      expect(screen.queryByText(/Total jatah melebihi/)).toBeNull()
    })

    it('kategori yang sudah jadi tetap hanya bisa dilepas jatahnya', async () => {
      const user = userEvent.setup()

      setupServer({
        budget: makeBudget({
          allocations: [{ categoryId: 'sewa', amount: 200_000 }],
          allocationTotal: 200_000,
        }),
        routes: {
          'PUT /budgets/current/allocations/sewa': (config) =>
            item(config, makeBudget()),
        },
      })
      renderPage()

      expect(await row(/^Sewa/)).toHaveTextContent('Bukan fleksibel lagi')
      await user.click(await row(/^Sewa/))

      const dialog = await screen.findByRole('dialog', { name: 'Jatah Sewa' })

      expect(within(dialog).queryByLabelText('Jatah periode ini')).toBeNull()
      expect(
        within(dialog).queryByRole('button', { name: 'Simpan' }),
      ).toBeNull()
      await user.click(
        within(dialog).getByRole('button', { name: 'Hapus jatah' }),
      )

      await waitFor(() => expect(bodies('put')).toEqual([{ amount: null }]))
    })

    it('pemasukan belum diisi: jatah tidak bisa diatur', async () => {
      setupServer({
        budget: makeBudget({
          income: null,
          flexibleFund: null,
          maxRealistic: null,
        }),
      })
      renderPage()

      expect(
        await screen.findByText(
          'Isi pemasukan bulanan dulu untuk mengatur jatah.',
        ),
      ).toBeVisible()
      expect(await screen.findByText('Makan')).toBeVisible()
      expect(screen.queryByRole('button', { name: /^Makan/ })).toBeNull()
      expect(
        screen.getByRole('button', { name: 'Pindahkan jatah' }),
      ).toBeDisabled()
    })

    it('kategori gagal dimuat: pesan, bukan "belum ada kategori"', async () => {
      setupServer({
        routes: { 'GET /categories': (config) => httpError(config, 500) },
      })
      renderPage()

      expect(
        await screen.findByText(/Kategori belum bisa dimuat/),
      ).toBeVisible()
      expect(screen.queryByText(/Belum ada kategori fleksibel/)).toBeNull()
      // F tetap tampil; B_h belum bisa dihitung tanpa kategori (BR-2).
      expect(await screen.findByTestId('flexible-fund-value')).toBeVisible()
      expect(screen.getByTestId('daily-limit-value')).toHaveTextContent('–')
    })
  })

  describe('pindahkan jatah', () => {
    const allocated = makeBudget({
      allocations: [
        { categoryId: 'makan', amount: 1_000_000 },
        { categoryId: 'hiburan', amount: 200_000 },
      ],
      allocationTotal: 1_200_000,
    })

    it('mengirim asal, tujuan, dan jumlah; tujuan tidak memuat kategori asal', async () => {
      const user = userEvent.setup()

      setupServer({
        budget: allocated,
        routes: {
          'POST /budgets/current/allocations/move': (config) =>
            item(
              config,
              makeBudget({
                allocations: [
                  { categoryId: 'makan', amount: 700_000 },
                  { categoryId: 'hiburan', amount: 200_000 },
                  { categoryId: 'transport', amount: 300_000 },
                ],
                allocationTotal: 1_200_000,
              }),
            ),
        },
      })
      renderPage()

      await user.click(
        await screen.findByRole('button', { name: 'Pindahkan jatah' }),
      )

      const dialog = await screen.findByRole('dialog', {
        name: 'Pindahkan jatah',
      })

      await user.selectOptions(within(dialog).getByLabelText('Dari'), 'makan')

      const targets = within(within(dialog).getByLabelText('Ke'))
        .getAllByRole('option')
        .map((option) => option.textContent)

      expect(targets).toEqual(['Pilih kategori tujuan', 'Hiburan', 'Transport'])
      expect(
        within(dialog).getByText(/Jatah tersedia Rp\s1\.000\.000/),
      ).toBeVisible()

      await user.selectOptions(within(dialog).getByLabelText('Ke'), 'transport')
      await user.type(within(dialog).getByLabelText('Jumlah'), '300000')
      await user.click(
        within(dialog).getByRole('button', { name: 'Pindahkan' }),
      )

      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
      expect(bodies('post')).toEqual([
        { fromCategoryId: 'makan', toCategoryId: 'transport', amount: 300_000 },
      ])
      expect(await row(/^Transport/)).toHaveTextContent(/Rp\s300\.000/)
      expect(await row(/^Makan/)).toHaveTextContent(/Rp\s700\.000/)
    })

    it('jumlah di atas jatah asal dan isian kosong ditolak di klien', async () => {
      const user = userEvent.setup()

      setupServer({ budget: allocated })
      renderPage()

      await user.click(
        await screen.findByRole('button', { name: 'Pindahkan jatah' }),
      )

      const dialog = await screen.findByRole('dialog', {
        name: 'Pindahkan jatah',
      })

      await user.click(
        within(dialog).getByRole('button', { name: 'Pindahkan' }),
      )
      expect(within(dialog).getByText('Pilih kategori asal.')).toBeVisible()
      expect(within(dialog).getByText('Pilih kategori tujuan.')).toBeVisible()

      await user.selectOptions(within(dialog).getByLabelText('Dari'), 'hiburan')
      await user.selectOptions(within(dialog).getByLabelText('Ke'), 'makan')
      await user.type(within(dialog).getByLabelText('Jumlah'), '200001')
      await user.click(
        within(dialog).getByRole('button', { name: 'Pindahkan' }),
      )

      expect(
        await within(dialog).findByText(/Jatah kategori asal tidak cukup/),
      ).toHaveTextContent(/Tersedia Rp\s200\.000/)
      expect(bodies('post')).toEqual([])
    })

    it('galat server allocationInsufficient tampil di isian jumlah', async () => {
      const user = userEvent.setup()

      setupServer({
        budget: allocated,
        routes: {
          'POST /budgets/current/allocations/move': (config) =>
            attrError(config, 'allocationInsufficient', 'amount'),
        },
      })
      renderPage()

      await user.click(
        await screen.findByRole('button', { name: 'Pindahkan jatah' }),
      )

      const dialog = await screen.findByRole('dialog')

      await user.selectOptions(within(dialog).getByLabelText('Dari'), 'makan')
      await user.selectOptions(within(dialog).getByLabelText('Ke'), 'hiburan')
      await user.type(within(dialog).getByLabelText('Jumlah'), '1000')
      await user.click(
        within(dialog).getByRole('button', { name: 'Pindahkan' }),
      )

      expect(
        await within(dialog).findByText(/Jatah kategori asal tidak cukup/),
      ).toBeVisible()
      expect(within(dialog).getByLabelText('Jumlah')).toBeInvalid()
    })

    it('tanpa jatah terpasang tombol nonaktif dengan penjelasan', async () => {
      setupServer()
      renderPage()

      expect(
        await screen.findByRole('button', { name: 'Pindahkan jatah' }),
      ).toBeDisabled()
      expect(
        screen.getByText(/Atur jatah di dua kategori fleksibel/),
      ).toBeVisible()
    })
  })

  describe('offline', () => {
    it('anggaran dari cache: baca-saja, tanpa tombol ubah', async () => {
      await kvSet(
        BUDGET_CURRENT_KEY,
        makeBudget({
          allocations: [{ categoryId: 'makan', amount: 1_000_000 }],
          allocationTotal: 1_000_000,
        }),
      )
      setOnline(false)
      setupServer({
        routes: { 'GET /budgets/current': (config) => networkError(config) },
      })
      renderPage()

      expect(await screen.findByText(/Mode baca-saja/)).toBeVisible()
      expect(await screen.findByText('Makan')).toBeVisible()
      expect(screen.queryByRole('button', { name: /^Makan/ })).toBeNull()
      expect(screen.queryByRole('button', { name: /^Pemasukan/ })).toBeNull()
      expect(
        screen.queryByRole('button', { name: /^Tagihan tetap/ }),
      ).toBeNull()
      expect(
        screen.getByRole('button', { name: 'Pindahkan jatah' }),
      ).toBeDisabled()
      expect(
        await screen.findByTestId('flexible-fund-value'),
      ).toHaveTextContent(/Rp\s3\.500\.000/)
    })

    it('periode sudah lewat: proyeksi periode berikutnya, jatah dari default kategori', async () => {
      await kvSet(
        BUDGET_CURRENT_KEY,
        makeBudget({
          periodStart: '2026-10-01',
          periodEnd: '2026-10-31',
          allocations: [{ categoryId: 'makan', amount: 9_999_999 }],
          allocationTotal: 9_999_999,
        }),
      )
      await put('goals', makeGoal({ targetAmount: 3_000_000, savedAmount: 0 }))
      await put('categories', makeCategory({ ...makan, monthlyLimit: 800_000 }))
      await put('categories', hiburan)
      setOnline(false)
      setupServer({
        routes: {
          'GET /budgets/current': (config) => networkError(config),
          'GET /categories': (config) => networkError(config),
          'GET /goals': (config) => networkError(config),
        },
      })
      renderPage()

      expect(
        await screen.findByRole('heading', { name: 'Periode berikutnya' }),
      ).toBeVisible()
      expect(screen.getByText(/1 Nov – 30 Nov 2026 · 30 hari/)).toBeVisible()
      expect(screen.getByText(/belum dibuat di server/)).toBeVisible()
      // Target 3 jt, tenggat 28 Feb 2027 → S 750.000 → F 4.250.000, N = 21.
      expect(
        await screen.findByTestId('flexible-fund-value'),
      ).toHaveTextContent(/Rp\s4\.250\.000/)
      expect(screen.getByTestId('daily-limit-value')).toHaveTextContent(
        /Rp\s202\.380/,
      )
      expect(screen.getByText('Perkiraan')).toBeVisible()
      // Jatah periode lama (9.999.999) tidak dipakai; yang tampil default kategori.
      expect(screen.getByText('Makan').closest('li')).toHaveTextContent(
        /Rp\s800\.000/,
      )
      expect(screen.queryByText(/9\.999\.999/)).toBeNull()
      expect(
        screen.queryByRole('button', { name: 'Pindahkan jatah' }),
      ).toBeNull()
    })

    it('kembali online: data server menggantikan cache dan tombol aktif', async () => {
      await kvSet(BUDGET_CURRENT_KEY, makeBudget())
      setOnline(false)
      setupServer({
        routes: { 'GET /budgets/current': (config) => networkError(config) },
      })
      renderPage()

      expect(await screen.findByText(/Mode baca-saja/)).toBeVisible()

      setupServer({ budget: makeBudget({ income: 8_500_000 }) })
      setOnline(true)

      expect(await row(/^Pemasukan/)).toHaveTextContent(/Rp\s8\.500\.000/)
      expect(screen.queryByText(/Mode baca-saja/)).toBeNull()
    })
  })
})
