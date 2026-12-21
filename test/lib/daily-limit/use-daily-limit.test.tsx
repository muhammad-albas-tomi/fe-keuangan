import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'

import { AuthProvider } from '#/lib/auth/context'
import { authStore, defaultInitState } from '#/lib/auth/store'
import type { GoalsSnapshot } from '#/lib/goals/api'
import { useDailyLimit } from '#/lib/daily-limit/use-daily-limit'
import type { TransactionRow } from '#/lib/transactions/view'

import { makeSession } from '../auth/fixtures'
import { makeBudget } from '../budgets/fixtures'
import { makeCategory } from '../categories/fixtures'
import { makeGoal } from '../goals/fixtures'
import { makeRow } from '../transactions/fixtures'

const mockUseBudget = jest.fn()
const mockUseCategories = jest.fn()
const mockUseTransactionsView = jest.fn()
const mockLoadGoals = jest.fn<Promise<GoalsSnapshot>, []>()

jest.mock('#/lib/budgets/queries', () => ({
  ...jest.requireActual<object>('#/lib/budgets/queries'),
  useBudget: () => mockUseBudget(),
}))
jest.mock('#/lib/categories/queries', () => ({
  useCategories: () => mockUseCategories(),
}))
jest.mock('#/lib/transactions/queries', () => ({
  useTransactionsView: () => mockUseTransactionsView(),
}))
jest.mock('#/lib/goals/api', () => ({
  loadGoals: () => mockLoadGoals(),
}))

// 16:59:30Z = 23:59:30 WIB, 21 Des 2026. Periode 1–31 Des (31 hari), N = 11.
const BEFORE_MIDNIGHT = new Date('2026-12-21T16:59:30.000Z')
const CATEGORIES = [
  makeCategory({ id: 'makan', kind: 'flexible' }),
  makeCategory({ id: 'sewa', kind: 'fixed' }),
]
const budgetRefetch = jest.fn()

function expense(overrides: Partial<TransactionRow>) {
  return makeRow({ categoryId: 'makan', type: 'expense', ...overrides })
}

function budgetQuery(
  budget: ReturnType<typeof makeBudget> | null,
  overrides: Record<string, unknown> = {},
) {
  return {
    data: { budget, source: 'server' },
    isPending: false,
    isError: false,
    refetch: budgetRefetch,
    readOnly: false,
    ...overrides,
  }
}

function loaded(data: unknown) {
  return { data, isPending: false, isError: false, refetch: jest.fn() }
}

function setup() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const wrapper = ({ children }: { children: ReactNode }) => (
    <AuthProvider>
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    </AuthProvider>
  )

  return renderHook(() => useDailyLimit(), { wrapper })
}

async function settle() {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(0)
  })
}

describe('lib/daily-limit/use-daily-limit', () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: BEFORE_MIDNIGHT })
    authStore.getState().setSession(makeSession('token'))
    // F = 3.300.000, U sampai kemarin = 1.100.000 → B_h = 2.200.000 / 11.
    mockUseBudget.mockReturnValue(
      budgetQuery(
        makeBudget({
          periodStart: '2026-12-01',
          periodEnd: '2026-12-31',
          totalDays: 31,
          flexibleFund: 3_300_000,
        }),
      ),
    )
    mockUseCategories.mockReturnValue(
      loaded({ categories: CATEGORIES, source: 'network' }),
    )
    mockUseTransactionsView.mockReturnValue(
      loaded([
        expense({ id: 'a', amount: 1_100_000, occurredOn: '2026-12-10' }),
        // Tagihan tetap dan pemasukan tidak masuk U (BR-2).
        makeRow({
          id: 'b',
          amount: 3_000_000,
          categoryId: 'sewa',
          occurredOn: '2026-12-01',
        }),
        makeRow({
          id: 'c',
          type: 'income',
          categoryId: null,
          amount: 9_000_000,
          occurredOn: '2026-12-02',
        }),
      ]),
    )
    mockLoadGoals.mockResolvedValue({ goals: [], source: 'server' })
    budgetRefetch.mockClear()
  })

  afterEach(() => {
    jest.useRealTimers()
    authStore.setState(defaultInitState)
    jest.clearAllMocks()
  })

  it('B_h dari F terkunci, U kategori fleksibel, dan sisa hari (N)', async () => {
    const { result } = setup()

    await settle()

    expect(result.current).toMatchObject({
      today: '2026-12-21',
      isPending: false,
      isError: false,
      spending: { spentBeforeToday: 1_100_000, spentToday: 0 },
      view: {
        limit: 200_000,
        remainingToday: 200_000,
        status: 'green',
        daysLeft: 11,
        projected: false,
      },
    })
    expect(budgetRefetch).not.toHaveBeenCalled()
  })

  it('transaksi yang masih di antrean langsung mengubah sisa dan status', async () => {
    const { result, rerender } = setup()

    await settle()
    expect(result.current.view?.status).toBe('green')

    mockUseTransactionsView.mockReturnValue(
      loaded([
        expense({ id: 'a', amount: 1_100_000, occurredOn: '2026-12-10' }),
        expense({
          id: 'new',
          amount: 170_000,
          occurredOn: '2026-12-21',
          syncState: 'pending',
          onServer: false,
        }),
      ]),
    )
    rerender()

    // 170.000 dari 200.000 = 85%: kuning (D-02).
    expect(result.current.spending.spentToday).toBe(170_000)
    expect(result.current.view).toMatchObject({
      remainingToday: 30_000,
      status: 'yellow',
    })
  })

  it('tengah malam lokal: hari baru, N berkurang, pengeluaran hari ini jadi U_prev', async () => {
    mockUseTransactionsView.mockReturnValue(
      loaded([
        expense({ id: 'a', amount: 1_100_000, occurredOn: '2026-12-10' }),
        expense({ id: 'today', amount: 150_000, occurredOn: '2026-12-21' }),
      ]),
    )

    const { result } = setup()

    await settle()
    expect(result.current.view).toMatchObject({
      limit: 200_000,
      remainingToday: 50_000,
      daysLeft: 11,
    })

    await act(async () => {
      await jest.advanceTimersByTimeAsync(30_000)
    })

    // F − U_prev = 3.300.000 − 1.250.000 = 2.050.000, N = 10.
    expect(result.current.today).toBe('2026-12-22')
    expect(result.current.spending).toEqual({
      spentBeforeToday: 1_250_000,
      spentToday: 0,
    })
    expect(result.current.view).toMatchObject({
      limit: 205_000,
      remainingToday: 205_000,
      status: 'green',
      daysLeft: 10,
    })
  })

  it('periode berakhir (offline): proyeksi dari target, berlabel perkiraan, dan server ditanya', async () => {
    mockUseBudget.mockReturnValue(
      budgetQuery(
        makeBudget({
          periodStart: '2026-11-01',
          periodEnd: '2026-11-30',
          totalDays: 30,
        }),
      ),
    )
    mockUseTransactionsView.mockReturnValue(loaded([]))
    // F = min(batas 2.000.000, P − T 5.000.000); periode baru 1–31 Des, N = 11.
    mockLoadGoals.mockResolvedValue({
      goals: [
        makeGoal({
          type: 'spending_cap',
          targetAmount: 2_000_000,
          deadline: null,
        }),
      ],
      source: 'server',
    })

    const { result } = setup()

    expect(result.current.isPending).toBe(true)

    await settle()

    expect(result.current.isPending).toBe(false)
    expect(result.current.view).toMatchObject({
      limit: 181_818,
      daysLeft: 11,
      projected: true,
    })
    expect(budgetRefetch).toHaveBeenCalledTimes(1)
  })

  it('pemasukan belum diisi: tidak ada B_h', async () => {
    mockUseBudget.mockReturnValue(
      budgetQuery(
        makeBudget({ income: null, flexibleFund: null, maxRealistic: null }),
      ),
    )

    const { result } = setup()

    await settle()

    expect(result.current.view).toBeNull()
    expect(result.current.budget?.income).toBeNull()
    expect(result.current.isPending).toBe(false)
  })

  it('pengguna baru tanpa anggaran: budget null dan tanpa B_h', async () => {
    mockUseBudget.mockReturnValue(budgetQuery(null))

    const { result } = setup()

    await settle()

    expect(result.current.budget).toBeNull()
    expect(result.current.view).toBeNull()
    expect(result.current.isError).toBe(false)
  })

  it('galat hanya bila belum ada data; refetch mengulang kueri yang gagal saja', async () => {
    const categoriesRefetch = jest.fn()

    mockUseBudget.mockReturnValue(
      budgetQuery(
        makeBudget({ periodStart: '2026-12-01', periodEnd: '2026-12-31' }),
        { isError: true },
      ),
    )
    mockUseCategories.mockReturnValue({
      data: undefined,
      isPending: false,
      isError: true,
      refetch: categoriesRefetch,
    })

    const { result } = setup()

    await settle()

    // Anggaran gagal diperbarui tetapi data lamanya ada; kategori belum pernah termuat.
    expect(result.current.isError).toBe(true)

    result.current.refetch()

    expect(categoriesRefetch).toHaveBeenCalledTimes(1)
    expect(budgetRefetch).not.toHaveBeenCalled()
  })
})
