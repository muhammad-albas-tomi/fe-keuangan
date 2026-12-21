import '../../lib/db/structured-clone'
import 'fake-indexeddb/auto'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider, createMemoryHistory } from '@tanstack/react-router'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { deleteDB } from 'idb'

import { AuthProvider } from '#/lib/auth/context'
import { authStore, defaultInitState } from '#/lib/auth/store'
import { closeDb } from '#/lib/db/database'
import { listOpen } from '#/lib/db/outbox'
import {
  BUDGET_CURRENT_KEY,
  DB_NAME,
  ONBOARDING_DISMISSED_KEY,
  SYNC_INITIAL_PULLED_KEY,
} from '#/lib/db/schema'
import { kvSet, putMany, replaceAll } from '#/lib/db/stores'
import { getRouter } from '#/router'
import type { AccountDto } from '#/types/api/account'
import type { BudgetDto } from '#/types/api/budget'
import type { CategoryDto } from '#/types/api/category'
import type { GoalDto } from '#/types/api/goal'
import type { TransactionDto } from '#/types/api/transaction'

import { makeAccount } from '../../lib/accounts/fixtures'
import { makeSession } from '../../lib/auth/fixtures'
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

jest.mock('#/lib/sync/use-transaction-sync', () => ({
  useTransactionSync: jest.fn(),
}))
jest.mock('@sentry/react', () => ({ captureException: jest.fn() }))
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

describe('Beranda', () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: NOW, doNotFake: [...REAL_EXCEPT_DATE] })
    // WIB: `occurredAt` ber-offset +07:00.
    jest.spyOn(Date.prototype, 'getTimezoneOffset').mockReturnValue(-420)
    authStore.getState().setSession(makeSession('access'))
    sessionStorage.clear()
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
})
