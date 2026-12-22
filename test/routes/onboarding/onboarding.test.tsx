import '../../lib/db/structured-clone'
import 'fake-indexeddb/auto'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { deleteDB } from 'idb'
import type { InternalAxiosRequestConfig } from 'axios'

import { AuthProvider } from '#/lib/auth/context'
import { authStore, defaultInitState } from '#/lib/auth/store'
import { closeDb } from '#/lib/db/database'
import { DB_NAME, ONBOARDING_DISMISSED_KEY } from '#/lib/db/schema'
import { kvGet } from '#/lib/db/stores'
import { OnboardingPage } from '#/routes/(authenticated)/onboarding/-components/onboarding-page'
import type { AccountDto } from '#/types/api/account'
import type { BudgetDto, FixedItemInput } from '#/types/api/budget'
import type { CategoryDto } from '#/types/api/category'
import type { GoalDto } from '#/types/api/goal'

import { makeAccount } from '../../lib/accounts/fixtures'
import { httpError, makeSession, ok } from '../../lib/auth/fixtures'
import { makeBudget, requests, serve } from '../../lib/budgets/fixtures'
import { makeCategory } from '../../lib/categories/fixtures'
import { goalUnrealisticError, makeGoal } from '../../lib/goals/fixtures'

jest.mock('#/lib/daily-limit/today', () => ({
  ...jest.requireActual<object>('#/lib/daily-limit/today'),
  localDateIn: () => '2026-11-01',
}))

// Server palsu berkeadaan: cukup untuk menjalankan alur dari awal sampai akhir.
type Server = {
  budget: BudgetDto | null
  goals: GoalDto[]
  accounts: AccountDto[]
  categories: CategoryDto[]
  /** POST akun dengan nama ini ditolak 409 satu kali. */
  rejectAccountName: string | null
  /** Bila diisi, POST target ditolak 400 `goalUnrealistic` dengan meta ini. */
  rejectGoalMaxRealistic: number | null
}

let server: Server

function body(config: InternalAxiosRequestConfig) {
  return JSON.parse(config.data as string) as Record<string, unknown>
}

function list(config: InternalAxiosRequestConfig, data: unknown[]) {
  return ok(config, {
    data,
    meta: { page: 1, totalPage: 1, totalData: data.length },
  })
}

function recompute(budget: BudgetDto): BudgetDto {
  const fixedTotal = budget.fixedItems.reduce((sum, i) => sum + i.amount, 0)
  const goal = server.goals.find((g) => g.isPrimary && g.type === 'savings')
  const savingsTarget = goal?.monthlyNeed ?? 0
  const income = budget.income

  return {
    ...budget,
    fixedTotal,
    savingsTarget,
    flexibleFund: income === null ? null : income - fixedTotal - savingsTarget,
    maxRealistic: income === null ? null : Math.max(0, income - fixedTotal),
  }
}

function startServer(initial: Partial<Server> = {}) {
  server = {
    budget: null,
    goals: [],
    accounts: [],
    categories: [
      makeCategory({ id: 'c-sewa', name: 'Sewa', kind: 'fixed' }),
      makeCategory({ id: 'c-listrik', name: 'Listrik', kind: 'fixed' }),
      makeCategory({ id: 'c-makan', name: 'Makan', kind: 'flexible' }),
    ],
    rejectAccountName: null,
    rejectGoalMaxRealistic: null,
    ...initial,
  }

  serve({
    'GET /budgets/current': (config) => ok(config, { data: server.budget }),
    'PUT /budgets/current': (config) => {
      const input = body(config) as {
        income?: number | null
        fixedItems?: FixedItemInput[]
      }
      const current =
        server.budget ??
        makeBudget({
          income: null,
          fixedItems: [],
          fixedTotal: 0,
          savingsTarget: 0,
          flexibleFund: null,
        })

      server.budget = recompute({
        ...current,
        ...(input.income === undefined ? {} : { income: input.income }),
        ...(input.fixedItems === undefined
          ? {}
          : {
              fixedItems: input.fixedItems.map((fixed, index) => ({
                ...fixed,
                id: `fx-${index}`,
              })),
            }),
      })

      return ok(config, { data: server.budget })
    },
    'GET /goals': (config) => list(config, server.goals),
    'POST /goals': (config) => {
      if (server.rejectGoalMaxRealistic !== null) {
        return goalUnrealisticError(config, server.rejectGoalMaxRealistic)
      }

      const input = body(config)
      const goal = makeGoal({
        id: 'goal-new',
        ...input,
        monthlyNeed: 1_500_000,
      })

      server.goals = [...server.goals, goal]

      if (server.budget) server.budget = recompute(server.budget)

      return ok(config, { data: goal }, 201)
    },
    'GET /categories': (config) => list(config, server.categories),
    'GET /accounts': (config) => list(config, server.accounts),
    'POST /accounts': (config) => {
      const input = body(config)

      if (input.name === server.rejectAccountName) {
        server.rejectAccountName = null

        return httpError(config, 409, ['accountNameTaken'])
      }

      const account = makeAccount({
        id: `acc-${server.accounts.length + 1}`,
        ...input,
        balance: input.openingBalance,
      } as Partial<AccountDto>)

      server.accounts = [...server.accounts, account]

      return ok(config, { data: account }, 201)
    },
  })
}

async function renderOnboarding() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  })
  const rootRoute = createRootRoute()
  const onboarding = createRoute({
    getParentRoute: () => rootRoute,
    path: '/onboarding',
    component: OnboardingPage,
  })
  const home = createRoute({
    getParentRoute: () => rootRoute,
    path: '/',
    component: () => <p>Beranda</p>,
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([onboarding, home]),
    history: createMemoryHistory({ initialEntries: ['/onboarding'] }),
  })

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

function posts(method: string, url: string) {
  return requests.filter(
    (request) =>
      (request.method ?? 'get').toUpperCase() === method && request.url === url,
  )
}

const next = (name = 'Lanjut') => screen.getByRole('button', { name })

beforeEach(() => {
  authStore.setState(defaultInitState)
  authStore.getState().setSession(makeSession('access'))
})

afterEach(async () => {
  jest.restoreAllMocks()
  await closeDb()
  await deleteDB(DB_NAME)
})

describe('onboarding — alur penuh (E2E-1)', () => {
  it('4 langkah → ringkasan F dan B_h → Mulai menulis penanda dan ke Beranda', async () => {
    const user = userEvent.setup()

    startServer()

    const router = await renderOnboarding()

    // Langkah 1
    expect(
      await screen.findByRole('heading', {
        name: 'Berapa pemasukan bulananmu?',
      }),
    ).toBeInTheDocument()
    expect(screen.getByLabelText('Langkah 1 dari 4')).toBeInTheDocument()
    await user.type(screen.getByLabelText('Pemasukan bulanan'), '8000000')
    await user.click(next())

    // Langkah 2: saran kategori tetap
    await screen.findByRole('heading', { name: 'Apa saja tagihan tetapmu?' })
    await user.click(await screen.findByRole('checkbox', { name: 'Sewa' }))
    await user.click(screen.getByRole('checkbox', { name: 'Listrik' }))
    await user.type(screen.getByLabelText('Nominal 1'), '2000000')
    await user.type(screen.getByLabelText('Nominal 2'), '1000000')
    await user.click(next())

    // Langkah 3
    await screen.findByRole('heading', { name: 'Punya target tabungan?' })
    await user.type(screen.getByLabelText('Nama target'), 'Dana darurat')
    await user.type(screen.getByLabelText('Jumlah target'), '3000000')
    fireEvent.change(screen.getByLabelText('Tenggat'), {
      target: { value: '2026-12-31' },
    })
    expect(await screen.findByText(/1\.500\.000/)).toBeInTheDocument()
    await user.click(next())

    // Langkah 4
    await screen.findByRole('heading', { name: 'Berapa saldo awalmu?' })
    await user.click(screen.getByRole('checkbox', { name: 'Tunai' }))
    await user.click(screen.getByRole('checkbox', { name: 'Rekening bank' }))
    await user.type(screen.getByLabelText('Saldo awal 1'), '250000')
    await user.type(screen.getByLabelText('Saldo awal 2'), '1000000')
    await user.click(next())

    // Ringkasan
    await screen.findByRole('heading', { name: 'Siap mulai' })
    expect(screen.getByText('Rp 116.666')).toBeInTheDocument()
    expect(screen.getByText('Rp 3.500.000')).toBeInTheDocument()
    expect(screen.getByText(/total saldo awal/)).toHaveTextContent(
      'Rp 1.250.000',
    )

    expect(posts('PUT', '/budgets/current').map((r) => body(r))).toEqual([
      { income: 8_000_000 },
      {
        fixedItems: [
          {
            name: 'Sewa',
            amount: 2_000_000,
            categoryId: 'c-sewa',
            dueDay: null,
          },
          {
            name: 'Listrik',
            amount: 1_000_000,
            categoryId: 'c-listrik',
            dueDay: null,
          },
        ],
      },
    ])
    expect(body(posts('POST', '/goals')[0])).toMatchObject({
      type: 'savings',
      name: 'Dana darurat',
      targetAmount: 3_000_000,
      deadline: '2026-12-31',
      isPrimary: true,
    })
    expect(posts('POST', '/accounts')).toHaveLength(2)

    await user.click(next('Mulai'))

    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
    expect(await kvGet(ONBOARDING_DISMISSED_KEY)).toBe(true)
  })
})

describe('onboarding — dilewati sebagian dan dilanjutkan', () => {
  it('melewati semua langkah: ringkasan menyatakan B_h belum tersedia, tanpa menulis ke server', async () => {
    const user = userEvent.setup()

    startServer()
    await renderOnboarding()

    for (const heading of [
      'Berapa pemasukan bulananmu?',
      'Apa saja tagihan tetapmu?',
      'Punya target tabungan?',
      'Berapa saldo awalmu?',
    ]) {
      await screen.findByRole('heading', { name: heading })
      await user.click(screen.getByRole('button', { name: 'Lewati' }))
    }

    await screen.findByRole('heading', { name: 'Siap mulai' })
    expect(screen.getByText('Batas harian belum tersedia')).toBeInTheDocument()
    expect(
      screen.getByText(/Belum diisi: Tagihan tetap, Target tabungan/),
    ).toBeInTheDocument()
    expect(requests.filter((r) => r.method !== 'get')).toEqual([])

    await user.click(screen.getByRole('button', { name: 'Isi pemasukan' }))

    expect(
      await screen.findByRole('heading', {
        name: 'Berapa pemasukan bulananmu?',
      }),
    ).toBeInTheDocument()
  })

  it('melanjutkan: dibuka di langkah pertama yang datanya kosong', async () => {
    startServer({ budget: makeBudget() })
    await renderOnboarding()

    expect(
      await screen.findByRole('heading', { name: 'Punya target tabungan?' }),
    ).toBeInTheDocument()
    expect(screen.getByLabelText('Langkah 3 dari 4')).toBeInTheDocument()
  })

  it('semua terisi: langsung ke ringkasan dengan angka dari engine', async () => {
    startServer({
      budget: makeBudget(),
      goals: [makeGoal({ targetAmount: 3_000_000, deadline: '2026-12-31' })],
      accounts: [makeAccount()],
    })
    await renderOnboarding()

    await screen.findByRole('heading', { name: 'Siap mulai' })
    expect(screen.getByText('Rp 116.666')).toBeInTheDocument()
  })

  it('ringkasan menjumlah saldo awal, bukan saldo turunan server yang bisa basi', async () => {
    startServer({
      budget: makeBudget(),
      goals: [makeGoal()],
      accounts: [makeAccount({ openingBalance: 250_000, balance: 999 })],
    })
    await renderOnboarding()

    await screen.findByRole('heading', { name: 'Siap mulai' })
    expect(screen.getByText(/total saldo awal/)).toHaveTextContent('Rp 250.000')
  })

  it('tombol Tutup di langkah 1 menulis penanda dan kembali ke Beranda', async () => {
    const user = userEvent.setup()

    startServer()

    const router = await renderOnboarding()

    await user.click(await screen.findByRole('button', { name: 'Tutup' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
    expect(await kvGet(ONBOARDING_DISMISSED_KEY)).toBe(true)
  })
})

describe('onboarding — validasi dan galat', () => {
  it('langkah 1 tanpa nominal ditolak tanpa memanggil server', async () => {
    const user = userEvent.setup()

    startServer()
    await renderOnboarding()
    await screen.findByLabelText('Pemasukan bulanan')
    await user.click(next())

    expect(await screen.findByText(/Isi pemasukan bulanan/)).toBeInTheDocument()
    expect(posts('PUT', '/budgets/current')).toHaveLength(0)
  })

  it('BR-5: target melebihi P − T ditolak dengan pratinjau "Maksimal", tanpa POST', async () => {
    const user = userEvent.setup()

    startServer({ budget: makeBudget() })
    await renderOnboarding()
    await screen.findByRole('heading', { name: 'Punya target tabungan?' })
    await user.type(screen.getByLabelText('Nama target'), 'Mobil')
    await user.type(screen.getByLabelText('Jumlah target'), '12000000')
    fireEvent.change(screen.getByLabelText('Tenggat'), {
      target: { value: '2026-12-31' },
    })

    expect(
      await screen.findByText(/Maksimal Rp\s5\.000\.000/),
    ).toBeInTheDocument()

    await user.click(next())

    expect(
      await screen.findByText('Perkecil target atau perpanjang tenggat.'),
    ).toBeInTheDocument()
    expect(posts('POST', '/goals')).toHaveLength(0)
  })

  it('BR-5 dari server: pesan memakai meta.maxRealistic, langkah tidak berpindah', async () => {
    const user = userEvent.setup()

    // Pratinjau klien (P 8 jt, T 3 jt) meloloskan; server menolak dengan maksimum 750 rb.
    startServer({ budget: makeBudget(), rejectGoalMaxRealistic: 750_000 })
    await renderOnboarding()
    await screen.findByRole('heading', { name: 'Punya target tabungan?' })
    await user.type(screen.getByLabelText('Nama target'), 'Laptop')
    await user.type(screen.getByLabelText('Jumlah target'), '3000000')
    fireEvent.change(screen.getByLabelText('Tenggat'), {
      target: { value: '2027-02-28' },
    })
    await user.click(next())

    expect(
      await screen.findByText(/Maksimal Rp\s750\.000 per bulan\./),
    ).toBeInTheDocument()
    expect(screen.queryByText(/9999999/)).not.toBeInTheDocument()
    expect(posts('POST', '/goals')).toHaveLength(1)
    expect(
      screen.getByRole('heading', { name: 'Punya target tabungan?' }),
    ).toBeInTheDocument()
  })

  it('langkah 4: satu akun ditolak, yang lain tersimpan, mengulang tidak membuat akun ganda', async () => {
    const user = userEvent.setup()

    startServer({
      budget: makeBudget(),
      goals: [makeGoal()],
      rejectAccountName: 'Rekening bank',
    })
    await renderOnboarding()
    await screen.findByRole('heading', { name: 'Berapa saldo awalmu?' })
    await user.click(screen.getByRole('checkbox', { name: 'Tunai' }))
    await user.click(screen.getByRole('checkbox', { name: 'Rekening bank' }))
    await user.type(screen.getByLabelText('Saldo awal 1'), '100')
    await user.type(screen.getByLabelText('Saldo awal 2'), '200')
    await user.click(next())

    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: 'Berapa saldo awalmu?' }),
    ).toBeInTheDocument()
    expect(server.accounts.map((account) => account.name)).toEqual(['Tunai'])

    await user.click(next())

    await screen.findByRole('heading', { name: 'Siap mulai' })
    // 2 percobaan pertama + hanya baris yang gagal diulang.
    expect(posts('POST', '/accounts')).toHaveLength(3)
    expect(server.accounts.map((account) => account.name)).toEqual([
      'Tunai',
      'Rekening bank',
    ])
  })

  it('offline saat dibuka: pesan butuh koneksi, alur tidak dibuka', async () => {
    jest.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    startServer()
    await renderOnboarding()

    expect(
      await screen.findByText('Butuh koneksi internet'),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Lanjut' }),
    ).not.toBeInTheDocument()
  })
})
