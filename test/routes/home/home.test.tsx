import '../../lib/db/structured-clone'
import 'fake-indexeddb/auto'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider, createMemoryHistory } from '@tanstack/react-router'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { deleteDB } from 'idb'

import { AuthProvider } from '#/lib/auth/context'
import { authStore, defaultInitState } from '#/lib/auth/store'
import { notifyDataChanged } from '#/lib/db/changes'
import { closeDb } from '#/lib/db/database'
import { listOpen } from '#/lib/db/outbox'
import {
  BUDGET_CURRENT_KEY,
  DB_NAME,
  ONBOARDING_DISMISSED_KEY,
  SYNC_INITIAL_PULLED_KEY,
} from '#/lib/db/schema'
import { kvSet, putMany, replaceAll } from '#/lib/db/stores'
import { usePushActive } from '#/lib/pwa/push-status'
import { getRouter } from '#/router'
import type { AccountDto } from '#/types/api/account'
import type { AdviceDto } from '#/types/api/advice'
import type { BudgetDto } from '#/types/api/budget'
import type { CategoryDto } from '#/types/api/category'
import type { DailyLimitDto } from '#/types/api/daily-limit'
import type { GoalDto } from '#/types/api/goal'
import type { TransactionDto } from '#/types/api/transaction'

import { makeAccount } from '../../lib/accounts/fixtures'
import { deferred, makeSession } from '../../lib/auth/fixtures'
import {
  httpError,
  item,
  makeBudget,
  networkError,
  requests,
  serve,
} from '../../lib/budgets/fixtures'
import { makeCategory } from '../../lib/categories/fixtures'
import { makeTransaction } from '../../lib/db/fixtures'
import { makeGoal } from '../../lib/goals/fixtures'
import { makeUpcoming } from '../../lib/recurring/fixtures'

jest.mock('#/lib/sync/use-transaction-sync', () => ({
  useTransactionSync: jest.fn(),
}))
jest.mock('@sentry/react', () => ({ captureException: jest.fn() }))
jest.mock('#/lib/pwa/push-status', () => ({
  ...jest.requireActual<object>('#/lib/pwa/push-status'),
  usePushActive: jest.fn(),
}))
jest.mock('@tanstack/react-router-devtools', () => ({
  TanStackRouterDevtoolsPanel: () => null,
}))

// 05:00Z = 12:00 WIB, 21 Des 2026. Periode 1–31 Des: N = 11.
const NOW = new Date('2026-12-21T05:00:00.000Z')
// Hanya `Date` yang dibekukan; timer, microtask, dan IndexedDB tetap nyata.
const REAL_EXCEPT_DATE = [
  'hrtime',
  'nextTick',
  'performance',
  'queueMicrotask',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'requestIdleCallback',
  'cancelIdleCallback',
  'setImmediate',
  'clearImmediate',
  'setInterval',
  'clearInterval',
  'setTimeout',
  'clearTimeout',
] as const

const AUTO_OPENED_KEY = 'batas-harian:onboarding-auto-opened'
const CATEGORIES = [
  makeCategory({ id: 'makan', name: 'Makan' }),
  makeCategory({ id: 'sewa', name: 'Sewa', kind: 'fixed' }),
]
// F = 3.300.000 dan pengeluaran fleksibel sampai kemarin 1.100.000
// → B_h = 2.200.000 / 11 = 200.000. Saldo: 5.000.000 − 1.100.000.
const DECEMBER_BUDGET = makeBudget({
  periodStart: '2026-12-01',
  periodEnd: '2026-12-31',
  totalDays: 31,
  flexibleFund: 3_300_000,
})
const PAST_EXPENSE = makeTransaction({
  id: 'past',
  categoryId: 'makan',
  amount: 1_100_000,
  occurredOn: '2026-12-10',
})

type Seed = {
  budget?: BudgetDto | null
  accounts?: AccountDto[]
  categories?: CategoryDto[]
  transactions?: TransactionDto[]
  goals?: GoalDto[]
  historyPulled?: boolean
}

async function seed({
  budget = DECEMBER_BUDGET,
  accounts = [makeAccount({ openingBalance: 5_000_000, balance: 3_900_000 })],
  categories = CATEGORIES,
  transactions = [PAST_EXPENSE],
  goals = [],
  historyPulled = true,
}: Seed = {}) {
  await kvSet(BUDGET_CURRENT_KEY, budget)
  await replaceAll('accounts', accounts)
  await replaceAll('categories', categories)
  await putMany('transactions', transactions)
  await replaceAll('goals', goals)

  if (historyPulled) await kvSet(SYNC_INITIAL_PULLED_KEY, true)
}

/** Semua request gagal tanpa respons: aplikasi hanya punya data perangkat. */
function goOffline() {
  jest.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
  serve({
    'GET /budgets/current': (config) => networkError(config),
    'GET /accounts': (config) => networkError(config),
    'GET /categories': (config) => networkError(config),
    'GET /goals': (config) => networkError(config),
  })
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

function hero() {
  return screen.getByRole('region', { name: 'Batas harian' })
}

type Routes = Parameters<typeof serve>[0]

/** Server menjawab semua kueri Beranda; `routes` menimpa per rute. */
function serveOnline(routes: Routes = {}) {
  serve({
    'GET /budgets/current': (config) => item(config, DECEMBER_BUDGET),
    'GET /accounts': (config) =>
      item(config, [
        makeAccount({ openingBalance: 5_000_000, balance: 3_900_000 }),
      ]),
    'GET /categories': (config) => item(config, CATEGORIES),
    'GET /goals': (config) => item(config, []),
    'GET /recurring/upcoming': (config) => item(config, []),
    'GET /daily-limit': (config) => item(config, makeDailyLimit()),
    'GET /advice': (config) => item(config, []),
    ...routes,
  })
}

function makeAdvice(overrides: Partial<AdviceDto> = {}): AdviceDto {
  return {
    id: 'adv-1',
    ruleCode: 'R05',
    message:
      'Amplop Makan sudah habis: terpakai Rp 1.100.000 dari jatah Rp 1.000.000. Pindahkan jatah atau tahan pengeluaran kategori ini.',
    amount: 1_100_000,
    shownOn: '2026-12-21',
    feedback: null,
    ...overrides,
  }
}

/** `GET /daily-limit` hari ini, sengaja berbeda dari hitungan lokal (200.000). */
function makeDailyLimit(overrides: Partial<DailyLimitDto> = {}): DailyLimitDto {
  return {
    date: '2026-12-21',
    source: 'live',
    periodStart: '2026-12-01',
    periodEnd: '2026-12-31',
    totalDays: 31,
    daysLeft: 11,
    flexibleFund: 3_300_000,
    spentBeforeToday: 1_650_000,
    spentToday: 50_000,
    limit: 150_000,
    remainingToday: 100_000,
    remainingPeriod: 1_600_000,
    status: 'green',
    initialPlan: 106_451,
    carryOver: 100_000,
    ...overrides,
  }
}

function serverRequests(url: string) {
  return requests.filter((request) => request.url === url)
}

/** Memberi waktu efek dan kueri yang (seharusnya tidak) berjalan. */
async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 100))
  })
}

describe('Beranda', () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: NOW, doNotFake: [...REAL_EXCEPT_DATE] })
    // WIB: `occurredAt` ber-offset +07:00.
    jest.spyOn(Date.prototype, 'getTimezoneOffset').mockReturnValue(-420)
    authStore.getState().setSession(makeSession('access'))
    sessionStorage.clear()
    // Status push belum diketahui: ringkasan kemarin tidak tampil.
    jest.mocked(usePushActive).mockReturnValue(undefined)
  })

  afterEach(async () => {
    jest.useRealTimers()
    jest.restoreAllMocks()
    authStore.setState(defaultInitState)
    await closeDb()
    await deleteDB(DB_NAME)
  })

  it('menampilkan B_h hari ini sebagai angka besar berstatus hijau, sisa, dan total saldo', async () => {
    await seed()
    goOffline()

    await renderAt('/')

    await screen.findByTestId('daily-limit-value')

    expect(screen.getByTestId('daily-limit-value')).toHaveTextContent('200.000')
    expect(screen.getByTestId('daily-limit-value')).toHaveClass('text-brand')
    expect(within(hero()).getByText('Aman')).toBeVisible()
    expect(screen.getByTestId('spent-today-value')).toHaveTextContent(/Rp\s0$/)
    expect(screen.getByTestId('remaining-today-value')).toHaveTextContent(
      /Rp\s200\.000/,
    )
    expect(screen.getByTestId('remaining-period-value')).toHaveTextContent(
      /Rp\s2\.200\.000/,
    )
    expect(within(hero()).getByText(/11 hari lagi/)).toBeVisible()
    expect(await screen.findByText(/Rp\s3\.900\.000/)).toBeVisible()
    expect(screen.queryByText('Perkiraan')).not.toBeInTheDocument()
  })

  it('offline: simpan lewat 2 ketukan setelah nominal mengubah sisa, status, dan saldo seketika', async () => {
    const user = userEvent.setup()

    await seed()
    goOffline()
    await renderAt('/')
    await screen.findByTestId('daily-limit-value')

    await user.click(screen.getByRole('button', { name: 'Catat transaksi' }))

    const dialog = await screen.findByRole('dialog', {
      name: 'Catat transaksi',
    })

    // Nominal 170.000 lewat papan angka.
    for (const key of ['1', '7', '0', '000']) {
      await user.click(within(dialog).getByRole('button', { name: key }))
    }

    // Setelah nominal: kategori (1) + Simpan (2).
    await user.click(within(dialog).getByRole('radio', { name: 'Makan' }))
    await user.click(within(dialog).getByRole('button', { name: 'Simpan' }))

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    // 170.000 dari 200.000 = 85%: kuning. B_h hari ini tidak berubah.
    await waitFor(() => {
      expect(screen.getByTestId('spent-today-value')).toHaveTextContent(
        /Rp\s170\.000/,
      )
    })
    expect(screen.getByTestId('daily-limit-value')).toHaveTextContent('200.000')
    expect(screen.getByTestId('remaining-today-value')).toHaveTextContent(
      /Rp\s30\.000/,
    )
    expect(within(hero()).getByText('Waspada')).toBeVisible()
    expect(screen.getByTestId('daily-limit-value')).toHaveClass('text-warn-ink')
    expect(screen.getByText(/Rp\s3\.730\.000/)).toBeVisible()

    // Hanya tertulis di perangkat (antrean), tanpa request tulis.
    const open = await listOpen()

    expect(open).toHaveLength(1)
    expect(open[0].data).toMatchObject({
      amount: 170_000,
      categoryId: 'makan',
      accountId: 'acc-1',
      occurredOn: '2026-12-21',
      occurredAt: '2026-12-21T12:00:00.000+07:00',
    })
    expect(requests.every((request) => request.method === 'get')).toBe(true)
  })

  it('melewati batas: merah, sisa menjadi "Lewat batas"', async () => {
    const user = userEvent.setup()

    await seed()
    goOffline()
    await renderAt('/')
    await screen.findByTestId('daily-limit-value')

    await user.click(screen.getByRole('button', { name: 'Catat transaksi' }))

    const dialog = await screen.findByRole('dialog')

    for (const key of ['2', '5', '0', '000']) {
      await user.click(within(dialog).getByRole('button', { name: key }))
    }

    await user.click(within(dialog).getByRole('radio', { name: 'Makan' }))
    await user.click(within(dialog).getByRole('button', { name: 'Simpan' }))

    await waitFor(() => {
      expect(within(hero()).getByText('Melewati batas')).toBeVisible()
    })
    expect(screen.getByTestId('remaining-today-value')).toHaveTextContent(
      /Rp\s50\.000/,
    )
    expect(within(hero()).getByText('Lewat batas')).toBeVisible()
    expect(screen.getByTestId('daily-limit-value')).toHaveClass('text-danger')
  })

  it('tagihan tetap tidak mengurangi batas harian', async () => {
    const user = userEvent.setup()

    await seed()
    goOffline()
    await renderAt('/')
    await screen.findByTestId('daily-limit-value')

    await user.click(screen.getByRole('button', { name: 'Catat transaksi' }))

    const dialog = await screen.findByRole('dialog')

    await user.click(within(dialog).getByRole('button', { name: /^50rb/ }))
    await user.click(within(dialog).getByRole('radio', { name: 'Sewa' }))
    await user.click(within(dialog).getByRole('button', { name: 'Simpan' }))

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    // Saldo turun (uang keluar), U tidak.
    expect(await screen.findByText(/Rp\s3\.850\.000/)).toBeVisible()
    expect(screen.getByTestId('spent-today-value')).toHaveTextContent(/Rp\s0$/)
  })

  it('?aksi=catat membuka form (offline) lalu menghapus param dari URL', async () => {
    await seed()
    goOffline()

    const router = await renderAt('/?aksi=catat')

    expect(
      await screen.findByRole('dialog', { name: 'Catat transaksi' }),
    ).toBeVisible()
    await waitFor(() => {
      expect(router.state.location.search).toEqual({})
    })
    expect(router.state.location.pathname).toBe('/')
    // Form berisi akun dari cache perangkat.
    expect(await screen.findByRole('radio', { name: /Dompet/ })).toBeChecked()
  })

  it('param aksi selain "catat" diabaikan', async () => {
    await seed()
    goOffline()

    await renderAt('/?aksi=lain')

    await screen.findByTestId('daily-limit-value')

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('pemasukan kosong: kartu ajakan ke penyiapan, tetap bisa mencatat', async () => {
    const user = userEvent.setup()

    await seed({
      budget: makeBudget({
        income: null,
        flexibleFund: null,
        maxRealistic: null,
      }),
    })
    goOffline()

    const router = await renderAt('/')

    expect(
      await screen.findByText('Isi pemasukan untuk melihat batas harian'),
    ).toBeVisible()
    expect(screen.queryByTestId('daily-limit-value')).not.toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Catat transaksi' }),
    ).toBeEnabled()

    await user.click(
      screen.getByRole('button', { name: 'Lanjutkan penyiapan' }),
    )

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/onboarding')
    })
  })

  it('belum pernah punya anggaran: kartu ajakan yang sama', async () => {
    await seed({ budget: null })
    goOffline()

    await renderAt('/')

    expect(
      await screen.findByText('Isi pemasukan untuk melihat batas harian'),
    ).toBeVisible()
  })

  it('periode lama habis dan offline: perkiraan dari target di perangkat', async () => {
    await seed({
      budget: makeBudget(),
      goals: [
        makeGoal({
          type: 'spending_cap',
          targetAmount: 2_000_000,
          deadline: null,
        }),
      ],
      transactions: [],
    })
    goOffline()

    await renderAt('/')

    // F = min(batas 2.000.000, P − T) dibagi 11 hari periode Des.
    expect(await screen.findByTestId('daily-limit-value')).toHaveTextContent(
      '181.818',
    )
    expect(within(hero()).getByText('Perkiraan')).toBeVisible()
    expect(within(hero()).getByText(/angka ini perkiraan/)).toBeVisible()
  })

  it('anggaran gagal dimuat (server 500): pesan dan coba lagi', async () => {
    const user = userEvent.setup()
    let failing = true

    await seed({ budget: null })
    serve({
      'GET /budgets/current': (config) =>
        failing ? httpError(config, 500) : item(config, DECEMBER_BUDGET),
      'GET /accounts': (config) => item(config, [makeAccount()]),
      'GET /categories': (config) => item(config, CATEGORIES),
      'GET /goals': (config) => item(config, []),
    })
    await renderAt('/')

    expect(
      await screen.findByText('Batas harian belum bisa dimuat'),
    ).toBeVisible()
    expect(screen.queryByTestId('daily-limit-value')).not.toBeInTheDocument()

    failing = false
    await user.click(screen.getByRole('button', { name: 'Coba lagi' }))

    expect(await screen.findByTestId('daily-limit-value')).toBeVisible()
  })

  it('tanpa akun aktif: form mengajak menambah akun', async () => {
    const user = userEvent.setup()

    await seed({
      accounts: [makeAccount({ archivedAt: '2026-12-01T00:00:00.000Z' })],
    })
    goOffline()
    await renderAt('/')

    expect(
      await screen.findByRole('link', { name: 'Tambah akun pertama' }),
    ).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'Catat transaksi' }))

    expect(await screen.findByText('Belum ada akun aktif')).toBeVisible()
    expect(screen.getByRole('link', { name: 'Tambah akun' })).toBeVisible()
  })

  it('riwayat belum ditarik penuh: catatan angka bisa berubah', async () => {
    await seed({ historyPulled: false })
    goOffline()

    await renderAt('/')

    expect(await screen.findByText(/masih disinkronkan/)).toBeVisible()
  })

  describe('perbandingan rencana awal (F07-2)', () => {
    // Periode Des 31 hari, N = 11 pada 21 Des: B_h = floor((F − U_prev) / 11),
    // rencana awal = floor(F / 31).
    it.each([
      {
        label: 'lebih tinggi',
        flexibleFund: 3_300_000,
        spentBefore: 1_100_000,
        plan: /Rencana awal Rp\s106\.451\/hari\./,
        verdict: /Hari ini Rp\s93\.549 lebih tinggi dari rencana\./,
      },
      {
        label: 'lebih rendah',
        flexibleFund: 3_300_000,
        spentBefore: 2_300_000,
        plan: /Rencana awal Rp\s106\.451\/hari\./,
        verdict: /Hari ini Rp\s15\.542 lebih rendah dari rencana\./,
      },
      {
        label: 'sesuai',
        flexibleFund: 3_100_000,
        spentBefore: 2_000_000,
        plan: /Rencana awal Rp\s100\.000\/hari\./,
        verdict: /Hari ini sesuai rencana\./,
      },
    ])(
      'B_h $label dari rencana: arah ditulis dengan kata',
      async ({ flexibleFund, spentBefore, plan, verdict }) => {
        await seed({
          budget: { ...DECEMBER_BUDGET, flexibleFund },
          transactions: [{ ...PAST_EXPENSE, amount: spentBefore }],
        })
        goOffline()

        await renderAt('/')

        const comparison = await screen.findByTestId('plan-comparison')

        expect(comparison).toHaveTextContent(plan)
        expect(comparison).toHaveTextContent(verdict)
      },
    )
  })

  describe('fallback server saat riwayat belum siap (T7)', () => {
    it('online: semua angka kartu dari server, lalu kembali ke lokal tanpa memasang ulang kartu', async () => {
      await seed({ historyPulled: false })
      serveOnline()

      await renderAt('/')

      expect(await screen.findByText(/angka dari server/)).toBeVisible()

      const value = screen.getByTestId('daily-limit-value')

      expect(value).toHaveTextContent('150.000')
      // s, sisa, dan rencana awal dari respons yang sama (A-S3-3).
      expect(screen.getByTestId('spent-today-value')).toHaveTextContent(
        /Rp\s50\.000/,
      )
      expect(screen.getByTestId('remaining-today-value')).toHaveTextContent(
        /Rp\s100\.000/,
      )
      expect(screen.getByTestId('remaining-period-value')).toHaveTextContent(
        /Rp\s1\.600\.000/,
      )
      expect(screen.getByTestId('plan-comparison')).toHaveTextContent(
        /Rp\s43\.549 lebih tinggi/,
      )
      expect(serverRequests('/daily-limit')).toHaveLength(1)

      // Tarikan pertama selesai.
      await act(async () => {
        await kvSet(SYNC_INITIAL_PULLED_KEY, true)
        notifyDataChanged('kv')
      })

      await waitFor(() => {
        expect(value).toHaveTextContent('200.000')
      })
      // Elemen yang sama: tanpa kerangka/pemasangan ulang di antaranya.
      expect(screen.getByTestId('daily-limit-value')).toBe(value)
      expect(screen.getByTestId('spent-today-value')).toHaveTextContent(
        /Rp\s0$/,
      )
      expect(screen.queryByText(/angka dari server/)).not.toBeInTheDocument()
      expect(screen.queryByText(/masih disinkronkan/)).not.toBeInTheDocument()
    })

    it('riwayat sudah siap: server tidak ditanya', async () => {
      await seed()
      serveOnline()

      await renderAt('/')
      await screen.findByTestId('daily-limit-value')
      await settle()

      expect(screen.getByTestId('daily-limit-value')).toHaveTextContent(
        '200.000',
      )
      expect(serverRequests('/daily-limit')).toHaveLength(0)
    })

    it('offline: tetap hitungan lokal tanpa request ke server', async () => {
      await seed({ historyPulled: false })
      goOffline()

      await renderAt('/')
      await screen.findByText(/masih disinkronkan/)
      await settle()

      expect(screen.getByTestId('daily-limit-value')).toHaveTextContent(
        '200.000',
      )
      expect(screen.queryByText(/angka dari server/)).not.toBeInTheDocument()
      expect(serverRequests('/daily-limit')).toHaveLength(0)
    })

    it('server gagal: hitungan lokal tanpa galat', async () => {
      await seed({ historyPulled: false })
      serveOnline({
        'GET /daily-limit': (config) => httpError(config, 500),
      })

      await renderAt('/')
      await screen.findByText(/masih disinkronkan/)
      await waitFor(() => {
        expect(serverRequests('/daily-limit')).toHaveLength(1)
      })
      await settle()

      expect(screen.getByTestId('daily-limit-value')).toHaveTextContent(
        '200.000',
      )
      expect(screen.queryByText(/belum bisa dimuat/)).not.toBeInTheDocument()
    })

    it('tanggal respons bukan hari ini menurut sesi: diabaikan', async () => {
      await seed({ historyPulled: false })
      serveOnline({
        'GET /daily-limit': (config) =>
          item(config, makeDailyLimit({ date: '2026-12-20' })),
      })

      await renderAt('/')
      await waitFor(() => {
        expect(serverRequests('/daily-limit')).toHaveLength(1)
      })
      await settle()

      expect(screen.getByTestId('daily-limit-value')).toHaveTextContent(
        '200.000',
      )
      expect(screen.queryByText(/angka dari server/)).not.toBeInTheDocument()
    })
  })

  describe('pengingat tagihan (F08-3)', () => {
    function reminders() {
      return screen.queryByRole('region', { name: 'Pengingat tagihan' })
    }

    it('hanya butir remind, urut jatuh tempo, paling banyak 3, dengan tautan Kelola', async () => {
      await seed()
      serveOnline({
        'GET /recurring/upcoming': (config) =>
          item(config, [
            makeUpcoming({
              ruleId: 'r-air',
              name: 'Air',
              amount: 120_000,
              dueOn: '2026-12-23',
              daysUntil: 2,
            }),
            makeUpcoming({
              ruleId: 'r-gaji',
              name: 'Gaji',
              type: 'income',
              categoryId: null,
              isFixedBill: false,
              remind: false,
              dueOn: '2026-12-21',
              daysUntil: 0,
            }),
            makeUpcoming({
              ruleId: 'r-internet',
              name: 'Internet',
              amount: 300_000,
              dueOn: '2026-12-22',
              daysUntil: 1,
            }),
            makeUpcoming({
              ruleId: 'r-listrik',
              name: 'Listrik',
              amount: 350_000,
              dueOn: '2026-12-21',
              daysUntil: 0,
            }),
            makeUpcoming({
              ruleId: 'r-sewa',
              name: 'Sewa',
              amount: 2_000_000,
              dueOn: '2026-12-23',
              daysUntil: 2,
            }),
            makeUpcoming({
              ruleId: 'r-kopi',
              name: 'Kopi',
              isFixedBill: false,
              remind: false,
              dueOn: '2026-12-22',
              daysUntil: 1,
            }),
          ]),
      })

      await renderAt('/')

      const card = await screen.findByRole('region', {
        name: 'Pengingat tagihan',
      })
      const items = within(card).getAllByRole('listitem')

      expect(items).toHaveLength(3)
      expect(items[0]).toHaveTextContent(/^Listrik · Rp\s350\.000 · hari ini$/)
      expect(items[1]).toHaveTextContent(/^Internet · Rp\s300\.000 · besok$/)
      expect(items[2]).toHaveTextContent(/^Air · Rp\s120\.000 · 2 hari lagi$/)
      expect(
        within(card).getByRole('link', { name: 'Kelola' }),
      ).toHaveAttribute('href', '/recurring')
      expect(serverRequests('/recurring/upcoming')[0].params).toEqual({
        days: 7,
      })
    })

    it('tanpa butir remind: kartu tidak tampil', async () => {
      await seed()
      serveOnline({
        'GET /recurring/upcoming': (config) =>
          item(config, [
            makeUpcoming({ isFixedBill: false, remind: false, daysUntil: 1 }),
            makeUpcoming({ ruleId: 'r-2', remind: false, daysUntil: 5 }),
          ]),
      })

      await renderAt('/')
      await waitFor(() => {
        expect(serverRequests('/recurring/upcoming')).toHaveLength(1)
      })
      await settle()

      expect(reminders()).not.toBeInTheDocument()
    })

    it('galat: kartu tidak tampil dan tidak ada pesan galat', async () => {
      await seed()
      serveOnline({
        'GET /recurring/upcoming': (config) => httpError(config, 500),
      })

      await renderAt('/')
      await waitFor(() => {
        expect(serverRequests('/recurring/upcoming')).toHaveLength(1)
      })
      await settle()

      expect(reminders()).not.toBeInTheDocument()
      expect(screen.queryByText(/belum bisa dimuat/)).not.toBeInTheDocument()
    })

    it('offline: kartu tidak tampil', async () => {
      await seed()
      goOffline()

      await renderAt('/')
      await screen.findByTestId('daily-limit-value')
      await settle()

      expect(reminders()).not.toBeInTheDocument()
    })
  })

  it('jatah amplop habis: chip kategori di form catat bertanda "Jatah habis", tetap bisa dipilih', async () => {
    const user = userEvent.setup()

    // Makan: jatah 1.000.000, terpakai 1.100.000 periode ini.
    await seed({
      budget: {
        ...DECEMBER_BUDGET,
        allocations: [{ categoryId: 'makan', amount: 1_000_000 }],
      },
    })
    goOffline()
    await renderAt('/')
    await screen.findByTestId('daily-limit-value')

    await user.click(screen.getByRole('button', { name: 'Catat transaksi' }))

    const dialog = await screen.findByRole('dialog')
    const makan = await within(dialog).findByRole('radio', {
      name: 'Makan Jatah habis',
    })

    expect(within(dialog).getByRole('radio', { name: 'Sewa' })).toBeVisible()
    await user.click(makan)
    expect(makan).toBeChecked()
  })

  describe('onboarding otomatis (D-33)', () => {
    // Pengguna baru: server menjawab `null` (belum pernah ada anggaran).
    function newUserOnline() {
      serve({
        'GET /budgets/current': (config) => item(config, null),
        'GET /accounts': (config) => item(config, [makeAccount()]),
        'GET /categories': (config) => item(config, CATEGORIES),
        'GET /goals': (config) => item(config, []),
      })
    }

    it('terbuka sekali; kembali ke Beranda tidak membukanya lagi', async () => {
      await seed({ budget: null })
      newUserOnline()

      const router = await renderAt('/')

      await waitFor(() => {
        expect(router.state.location.pathname).toBe('/onboarding')
      })

      await act(async () => {
        await router.navigate({ to: '/' })
      })

      await screen.findByText('Isi pemasukan untuk melihat batas harian')
      expect(router.state.location.pathname).toBe('/')
    })

    it('sudah ditutup di perangkat ini: tidak dibuka otomatis', async () => {
      await seed({ budget: null })
      await kvSet(ONBOARDING_DISMISSED_KEY, true)
      newUserOnline()

      const router = await renderAt('/')

      await screen.findByText('Isi pemasukan untuk melihat batas harian')
      expect(router.state.location.pathname).toBe('/')
      expect(sessionStorage.getItem(AUTO_OPENED_KEY)).toBeNull()
    })

    it('offline (anggaran dari cache): tidak dibuka otomatis', async () => {
      await seed({ budget: null })
      goOffline()

      const router = await renderAt('/')

      await screen.findByText('Isi pemasukan untuk melihat batas harian')
      expect(router.state.location.pathname).toBe('/')
    })

    it('sudah punya anggaran tanpa pemasukan: tidak dibuka otomatis', async () => {
      await seed()
      serve({
        'GET /budgets/current': (config) =>
          item(config, makeBudget({ income: null, flexibleFund: null })),
        'GET /accounts': (config) => item(config, [makeAccount()]),
        'GET /categories': (config) => item(config, CATEGORIES),
        'GET /goals': (config) => item(config, []),
      })

      const router = await renderAt('/')

      await screen.findByText('Isi pemasukan untuk melihat batas harian')
      expect(router.state.location.pathname).toBe('/')
    })

    it('dibuka dari shortcut catat: tidak dialihkan, form tetap terbuka', async () => {
      await seed({ budget: null })
      newUserOnline()

      const router = await renderAt('/?aksi=catat')

      expect(await screen.findByRole('dialog')).toBeVisible()
      await waitFor(() => {
        expect(sessionStorage.getItem(AUTO_OPENED_KEY)).toBe('1')
      })
      expect(router.state.location.pathname).toBe('/')
    })
  })

  describe('saran (F09)', () => {
    function adviceCard() {
      return screen.queryByRole('region', { name: 'Saran untukmu' })
    }

    async function adviceSettled() {
      await waitFor(() => {
        expect(serverRequests('/advice')).toHaveLength(1)
      })
      await settle()
    }

    it('satu saran: pesan dengan angka rupiah, umpan balik belum dipilih', async () => {
      await seed()
      serveOnline({
        'GET /advice': (config) =>
          item(config, [
            makeAdvice({
              ruleCode: 'R02',
              message:
                'Sisa Rp 150.000 hari ini bisa ditabung atau dibawa ke besok.',
              amount: 150_000,
            }),
          ]),
      })

      await renderAt('/')

      const card = await screen.findByRole('region', { name: 'Saran untukmu' })
      const items = within(card).getAllByRole('listitem')

      expect(items).toHaveLength(1)
      expect(items[0]).toHaveTextContent(
        /Sisa Rp\s150\.000 hari ini bisa ditabung/,
      )
      expect(
        within(card).getByRole('button', { name: 'Berguna' }),
      ).toHaveAttribute('aria-pressed', 'false')
      expect(
        within(card).getByRole('button', { name: 'Tidak berguna' }),
      ).toHaveAttribute('aria-pressed', 'false')
    })

    it('dua saran hari ini tampil; saran tanggal lain dan butir ketiga tidak', async () => {
      await seed()
      serveOnline({
        'GET /advice': (config) =>
          item(config, [
            makeAdvice({ id: 'a', message: 'Saran A Rp 10.000.' }),
            makeAdvice({
              id: 'kemarin',
              shownOn: '2026-12-20',
              message: 'Saran kemarin Rp 20.000.',
            }),
            makeAdvice({ id: 'b', message: 'Saran B Rp 30.000.' }),
            makeAdvice({ id: 'c', message: 'Saran C Rp 40.000.' }),
          ]),
      })

      await renderAt('/')

      const card = await screen.findByRole('region', { name: 'Saran untukmu' })
      const items = within(card).getAllByRole('listitem')

      expect(items).toHaveLength(2)
      expect(items[0]).toHaveTextContent('Saran A')
      expect(items[1]).toHaveTextContent('Saran B')
      expect(screen.queryByText(/Saran kemarin/)).not.toBeInTheDocument()
      expect(screen.queryByText(/Saran C/)).not.toBeInTheDocument()
    })

    it('tanpa saran: kartu tidak tampil', async () => {
      await seed()
      serveOnline()

      await renderAt('/')
      await adviceSettled()

      expect(adviceCard()).not.toBeInTheDocument()
      expect(screen.getByTestId('daily-limit-value')).toHaveTextContent(
        '200.000',
      )
    })

    it('pemasukan belum diisi: tanpa kartu saran dan tanpa galat', async () => {
      const noIncome = makeBudget({
        income: null,
        flexibleFund: null,
        maxRealistic: null,
      })

      await seed({ budget: noIncome })
      await kvSet(ONBOARDING_DISMISSED_KEY, true)
      serveOnline({
        'GET /budgets/current': (config) => item(config, noIncome),
      })

      await renderAt('/')

      expect(
        await screen.findByText('Isi pemasukan untuk melihat batas harian'),
      ).toBeVisible()
      await adviceSettled()

      expect(adviceCard()).not.toBeInTheDocument()
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })

    it('gagal memuat saran: kartu tidak tampil, bagian lain Beranda tetap berfungsi', async () => {
      await seed()
      serveOnline({
        'GET /advice': (config) => httpError(config, 500),
      })

      await renderAt('/')
      await adviceSettled()

      expect(adviceCard()).not.toBeInTheDocument()
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      expect(screen.queryByText(/belum bisa dimuat/)).not.toBeInTheDocument()
      expect(screen.getByTestId('daily-limit-value')).toHaveTextContent(
        '200.000',
      )
      expect(
        screen.getByRole('region', { name: 'Ringkasan saldo' }),
      ).toBeVisible()
      expect(
        screen.getByRole('region', { name: 'Transaksi terakhir' }),
      ).toBeVisible()
      expect(
        screen.getByRole('button', { name: 'Catat transaksi' }),
      ).toBeEnabled()
    })

    it('offline: saran tidak diminta dan tidak tampil, Beranda tetap dari perangkat', async () => {
      await seed()
      goOffline()

      await renderAt('/')
      await screen.findByTestId('daily-limit-value')
      await settle()

      expect(serverRequests('/advice')).toHaveLength(0)
      expect(adviceCard()).not.toBeInTheDocument()
      expect(
        screen.getByRole('region', { name: 'Transaksi terakhir' }),
      ).toBeVisible()
    })

    it('lewat tengah malam: saran kemarin tidak tampil lagi walau masih di cache dan dikirim server', async () => {
      await seed()
      serveOnline({
        'GET /advice': (config) => item(config, [makeAdvice()]),
      })

      await renderAt('/')
      await screen.findByRole('region', { name: 'Saran untukmu' })

      // 00:05 WIB, 22 Des; tab kembali terlihat.
      jest.setSystemTime(new Date('2026-12-21T17:05:00.000Z'))
      act(() => {
        document.dispatchEvent(new Event('visibilitychange', { bubbles: true }))
      })

      await waitFor(() => {
        expect(adviceCard()).not.toBeInTheDocument()
      })
      await waitFor(() => {
        expect(serverRequests('/advice').length).toBeGreaterThanOrEqual(2)
      })
      await settle()
      expect(adviceCard()).not.toBeInTheDocument()
    })

    it('umpan balik: terkunci selama mengirim, lalu tersimpan dan bisa diubah', async () => {
      const user = userEvent.setup()
      const gate = deferred<void>()
      let saved = makeAdvice()

      await seed()
      serveOnline({
        'GET /advice': (config) => item(config, [saved]),
        'POST /advice/adv-1/feedback': async (config) => {
          await gate.promise
          saved = {
            ...saved,
            ...(JSON.parse(config.data as string) as Pick<
              AdviceDto,
              'feedback'
            >),
          }

          return item(config, saved)
        },
      })

      await renderAt('/')

      const card = await screen.findByRole('region', { name: 'Saran untukmu' })
      const helpful = within(card).getByRole('button', { name: 'Berguna' })
      const notHelpful = within(card).getByRole('button', {
        name: 'Tidak berguna',
      })

      await user.click(helpful)

      await waitFor(() => {
        expect(helpful).toBeDisabled()
      })
      expect(notHelpful).toBeDisabled()
      expect(helpful).toHaveAttribute('aria-pressed', 'false')

      await act(async () => {
        gate.resolve()
        await gate.promise
      })

      await waitFor(() => {
        expect(helpful).toHaveAttribute('aria-pressed', 'true')
      })
      expect(notHelpful).toHaveAttribute('aria-pressed', 'false')
      expect(within(card).getByRole('status')).toHaveTextContent(
        'pilihanmu tersimpan',
      )

      await user.click(notHelpful)

      await waitFor(() => {
        expect(notHelpful).toHaveAttribute('aria-pressed', 'true')
      })
      expect(helpful).toHaveAttribute('aria-pressed', 'false')
      expect(
        serverRequests('/advice/adv-1/feedback').map((request) =>
          JSON.parse(request.data as string),
        ),
      ).toEqual([{ feedback: 'helpful' }, { feedback: 'not_helpful' }])
    })

    it('pilihan tersimpan tampil saat dibuka; gagal mengubah: pesan, pilihan lama tetap', async () => {
      const user = userEvent.setup()

      await seed()
      serveOnline({
        'GET /advice': (config) =>
          item(config, [makeAdvice({ feedback: 'helpful' })]),
        'POST /advice/adv-1/feedback': (config) => httpError(config, 500),
      })

      await renderAt('/')

      const card = await screen.findByRole('region', { name: 'Saran untukmu' })
      const helpful = within(card).getByRole('button', { name: 'Berguna' })
      const notHelpful = within(card).getByRole('button', {
        name: 'Tidak berguna',
      })

      expect(helpful).toHaveAttribute('aria-pressed', 'true')

      await user.click(notHelpful)

      expect(await within(card).findByRole('alert')).toHaveTextContent(
        'Pilihanmu belum tersimpan.',
      )
      expect(helpful).toHaveAttribute('aria-pressed', 'true')
      expect(notHelpful).toHaveAttribute('aria-pressed', 'false')
      expect(notHelpful).toBeEnabled()
      expect(within(card).queryByRole('status')).not.toBeInTheDocument()
    })
  })

  describe('target utama', () => {
    function goalCard() {
      return screen.findByRole('region', { name: 'Target utama' })
    }

    it('tabungan, offline dari cache perangkat: progres dan jumlah', async () => {
      await seed({
        goals: [
          makeGoal({
            savedAmount: 1_200_000,
            targetAmount: 3_000_000,
            progressPercent: 40,
          }),
        ],
      })
      goOffline()

      await renderAt('/')

      const card = await goalCard()

      expect(within(card).getByText('Dana darurat')).toBeVisible()
      expect(card).toHaveTextContent(
        /40%\s*Rp\s1\.200\.000 dari Rp\s3\.000\.000/,
      )
      expect(
        within(card).getByRole('progressbar', { name: 'Progres Dana darurat' }),
      ).toHaveAttribute('aria-valuenow', '40')
      expect(
        within(card).getByRole('link', { name: 'Lihat target' }),
      ).toHaveAttribute('href', '/goals')
    })

    it('batas belanja melewati batas: persen dari server, bilah penuh merah, lencana', async () => {
      await seed()
      serveOnline({
        'GET /goals': (config) =>
          item(config, [
            makeGoal({
              type: 'spending_cap',
              name: 'Jajan',
              targetAmount: 2_000_000,
              deadline: null,
              monthlyNeed: null,
              progressPercent: 112,
            }),
          ]),
      })

      await renderAt('/')

      const card = await goalCard()

      expect(within(card).getByText('Batas belanja per bulan')).toBeVisible()
      expect(card).toHaveTextContent(
        /112%\s*terpakai dari batas Rp\s2\.000\.000/,
      )
      expect(within(card).getByText('Melewati batas')).toBeVisible()

      const bar = within(card).getByRole('progressbar', {
        name: 'Progres Jajan',
      })

      expect(bar).toHaveAttribute('aria-valuenow', '100')
      expect(bar.firstElementChild).toHaveClass('bg-danger')
    })

    it('batas belanja 85%: warna dan lencana "Waspada" sama dengan layar Target', async () => {
      await seed({
        goals: [
          makeGoal({
            type: 'spending_cap',
            name: 'Jajan',
            targetAmount: 2_000_000,
            deadline: null,
            monthlyNeed: null,
            progressPercent: 85,
          }),
        ],
      })
      goOffline()

      const router = await renderAt('/')
      const card = await goalCard()

      expect(within(card).getByText('Waspada')).toBeVisible()
      expect(
        within(card).getByRole('progressbar', { name: 'Progres Jajan' })
          .firstElementChild,
      ).toHaveClass('bg-warn')

      await userEvent.click(
        within(card).getByRole('link', { name: 'Lihat target' }),
      )
      await waitFor(() => expect(router.state.location.pathname).toBe('/goals'))

      const goal = await screen.findByRole('article', { name: 'Jajan' })

      expect(within(goal).getByText('Waspada')).toBeVisible()
      expect(
        within(goal).getByRole('progressbar', { name: 'Progres Jajan' })
          .firstElementChild,
      ).toHaveClass('bg-warn')
    })

    it('tanpa target utama: ajakan singkat ke Target', async () => {
      await seed()
      serveOnline({
        'GET /goals': (config) =>
          item(config, [makeGoal({ isPrimary: false })]),
      })

      await renderAt('/')

      const card = await goalCard()

      expect(card).toHaveTextContent('Belum ada target utama')
      expect(within(card).queryByRole('progressbar')).not.toBeInTheDocument()
      expect(
        within(card).getByRole('link', { name: 'Buat target' }),
      ).toHaveAttribute('href', '/goals')
    })
  })

  describe('transaksi terakhir', () => {
    const RECENT = [
      makeTransaction({
        id: 't1',
        clientId: 'c1',
        categoryId: 'makan',
        amount: 20_000,
        occurredOn: '2026-12-21',
        occurredAt: '2026-12-21T10:00:00+07:00',
        note: 'Bakso',
      }),
      makeTransaction({
        id: 't2',
        clientId: 'c2',
        type: 'income',
        categoryId: null,
        amount: 500_000,
        occurredOn: '2026-12-21',
        occurredAt: '2026-12-21T08:00:00+07:00',
      }),
      makeTransaction({
        id: 't3',
        clientId: 'c3',
        categoryId: 'makan',
        amount: 30_000,
        occurredOn: '2026-12-20',
        occurredAt: '2026-12-20T19:00:00+07:00',
      }),
      makeTransaction({
        id: 't4',
        clientId: 'c4',
        categoryId: 'sewa',
        amount: 1_000_000,
        occurredOn: '2026-12-20',
        occurredAt: '2026-12-20T07:00:00+07:00',
      }),
      makeTransaction({
        id: 't5',
        clientId: 'c5',
        categoryId: 'makan',
        amount: 15_000,
        occurredOn: '2026-12-19',
        occurredAt: '2026-12-19T12:00:00+07:00',
      }),
    ]

    function recent() {
      return screen.findByRole('region', { name: 'Transaksi terakhir' })
    }

    it('lima terbaru dari perangkat, urutan dan isi baris seperti Riwayat, dengan tautan ke Riwayat', async () => {
      await seed({
        transactions: [
          ...RECENT,
          makeTransaction({
            id: 't6',
            clientId: 'c6',
            categoryId: 'makan',
            amount: 12_000,
            occurredOn: '2026-12-18',
          }),
          PAST_EXPENSE,
        ],
      })
      goOffline()

      await renderAt('/')

      const card = await recent()
      const items = within(card).getAllByRole('listitem')

      expect(items).toHaveLength(5)
      expect(items[0]).toHaveTextContent(/^MakanDompet · Bakso-Rp\s20\.000$/)
      expect(items[1]).toHaveTextContent(/^PemasukanDompet\+Rp\s500\.000$/)
      expect(items[2]).toHaveTextContent(/^Makan.*-Rp\s30\.000$/)
      expect(items[3]).toHaveTextContent(/^Sewa.*-Rp\s1\.000\.000$/)
      expect(items[4]).toHaveTextContent(/^Makan.*-Rp\s15\.000$/)
      expect(
        within(card)
          .getAllByRole('heading', { level: 3 })
          .map((heading) => heading.textContent),
      ).toEqual([
        'Hari ini, 21 Des 2026',
        'Kemarin, 20 Des 2026',
        'Sab, 19 Des 2026',
      ])
      expect(card).not.toHaveTextContent(/12\.000|1\.100\.000/)
      expect(
        within(card).getByRole('link', { name: 'Lihat riwayat' }),
      ).toHaveAttribute('href', '/transactions')
    })

    it('mencatat: transaksi baru langsung paling atas, tetap lima', async () => {
      const user = userEvent.setup()

      await seed({ transactions: RECENT })
      goOffline()
      await renderAt('/')

      const card = await recent()

      await user.click(screen.getByRole('button', { name: 'Catat transaksi' }))

      const dialog = await screen.findByRole('dialog')

      for (const key of ['1', '7', '0', '000']) {
        await user.click(within(dialog).getByRole('button', { name: key }))
      }

      await user.click(within(dialog).getByRole('radio', { name: 'Makan' }))
      await user.click(within(dialog).getByRole('button', { name: 'Simpan' }))

      await waitFor(() => {
        expect(within(card).getAllByRole('listitem')[0]).toHaveTextContent(
          /^Makan.*-Rp\s170\.000Belum tersinkron$/,
        )
      })

      const items = within(card).getAllByRole('listitem')

      expect(items).toHaveLength(5)
      expect(items[1]).toHaveTextContent(/-Rp\s20\.000$/)
      expect(card).not.toHaveTextContent(/15\.000/)
    })

    it('kosong: pesan pendek', async () => {
      await seed({ transactions: [] })
      goOffline()

      await renderAt('/')

      const card = await recent()

      expect(card).toHaveTextContent('Belum ada transaksi.')
      expect(within(card).queryByRole('listitem')).not.toBeInTheDocument()
    })
  })

  describe('ringkasan kemarin', () => {
    function summary() {
      return screen.queryByRole('region', { name: 'Ringkasan kemarin' })
    }

    function yesterday(overrides: Partial<DailyLimitDto>) {
      return makeDailyLimit({
        date: '2026-12-20',
        source: 'snapshot',
        daysLeft: 12,
        ...overrides,
      })
    }

    it.each([
      {
        label: 'sisa',
        dto: { spentToday: 120_000, limit: 200_000, remainingToday: 80_000 },
        text: /Terpakai Rp\s120\.000 dari batas Rp\s200\.000, sisa Rp\s80\.000\./,
      },
      {
        label: 'lewat',
        dto: { spentToday: 250_000, limit: 200_000, remainingToday: -50_000 },
        text: /Terpakai Rp\s250\.000 dari batas Rp\s200\.000, lewat Rp\s50\.000\./,
      },
    ])(
      'push tidak aktif dan online: terpakai dari batas, $label',
      async ({ dto, text }) => {
        jest.mocked(usePushActive).mockReturnValue(false)
        await seed()
        serveOnline({
          'GET /daily-limit': (config) => item(config, yesterday(dto)),
        })

        await renderAt('/')

        const card = await screen.findByRole('region', {
          name: 'Ringkasan kemarin',
        })

        expect(card).toHaveTextContent(text)
        expect(serverRequests('/daily-limit')).toHaveLength(1)
        expect(serverRequests('/daily-limit')[0].params).toEqual({
          date: '2026-12-20',
        })
      },
    )

    it.each([
      { label: 'aktif', active: true },
      { label: 'belum diketahui', active: undefined },
    ])('push $label: tidak tampil dan tidak diminta', async ({ active }) => {
      jest.mocked(usePushActive).mockReturnValue(active)
      await seed()
      serveOnline({
        'GET /daily-limit': (config) =>
          item(config, yesterday({ spentToday: 1 })),
      })

      await renderAt('/')
      await screen.findByTestId('daily-limit-value')
      await settle()

      expect(summary()).not.toBeInTheDocument()
      expect(serverRequests('/daily-limit')).toHaveLength(0)
    })

    it('snapshot kemarin tidak ada (404): tidak tampil, tanpa galat', async () => {
      jest.mocked(usePushActive).mockReturnValue(false)
      await seed()
      serveOnline({
        'GET /daily-limit': (config) =>
          httpError(config, 404, ['snapshotNotFound']),
      })

      await renderAt('/')
      await waitFor(() => {
        expect(serverRequests('/daily-limit')).toHaveLength(1)
      })
      await settle()

      expect(summary()).not.toBeInTheDocument()
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })

    it('offline: tidak tampil dan tidak diminta', async () => {
      jest.mocked(usePushActive).mockReturnValue(false)
      await seed()
      goOffline()

      await renderAt('/')
      await screen.findByTestId('daily-limit-value')
      await settle()

      expect(summary()).not.toBeInTheDocument()
      expect(serverRequests('/daily-limit')).toHaveLength(0)
    })
  })

  it('urutan Beranda: batas harian, saran, tagihan, kemarin, target, saldo, transaksi, Laporan, lalu Catat', async () => {
    jest.mocked(usePushActive).mockReturnValue(false)
    await seed()
    serveOnline({
      'GET /advice': (config) => item(config, [makeAdvice()]),
      'GET /recurring/upcoming': (config) =>
        item(config, [makeUpcoming({ daysUntil: 1, dueOn: '2026-12-22' })]),
      'GET /daily-limit': (config) =>
        item(
          config,
          makeDailyLimit({ date: '2026-12-20', source: 'snapshot' }),
        ),
      'GET /goals': (config) => item(config, [makeGoal()]),
    })

    await renderAt('/')
    await screen.findByTestId('daily-limit-value')

    const sections = [
      hero(),
      await screen.findByRole('region', { name: 'Saran untukmu' }),
      await screen.findByRole('region', { name: 'Pengingat tagihan' }),
      await screen.findByRole('region', { name: 'Ringkasan kemarin' }),
      await screen.findByRole('region', { name: 'Target utama' }),
      await screen.findByRole('region', { name: 'Ringkasan saldo' }),
      await screen.findByRole('region', { name: 'Transaksi terakhir' }),
      screen.getByRole('link', { name: /^Laporan/ }),
      screen.getByRole('button', { name: 'Catat transaksi' }),
    ]

    sections.slice(1).forEach((section, index) => {
      expect(
        sections[index].compareDocumentPosition(section) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy()
    })
    expect(screen.getByRole('link', { name: /^Laporan/ })).toHaveAttribute(
      'href',
      '/reports',
    )
  })
})
