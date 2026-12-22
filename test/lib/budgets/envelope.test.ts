import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook } from '@testing-library/react'
import { createElement } from 'react'
import type { ReactNode } from 'react'

import { AuthProvider } from '#/lib/auth/context'
import { authStore, defaultInitState } from '#/lib/auth/store'
import {
  defaultAllocations,
  envelopeUsage,
  useEnvelopeUsage,
} from '#/lib/budgets/envelope'
import { flexibleSpending } from '#/lib/transactions/selectors'
import type { TransactionRow } from '#/lib/transactions/view'

import { makeSession } from '../auth/fixtures'
import { makeCategory } from '../categories/fixtures'
import { makeRow } from '../transactions/fixtures'
import { makeBudget } from './fixtures'

const mockUseBudget = jest.fn()
const mockUseCategories = jest.fn()
const mockUseTransactionsView = jest.fn()

jest.mock('#/lib/budgets/queries', () => ({
  useBudget: () => mockUseBudget(),
}))
jest.mock('#/lib/categories/queries', () => ({
  useCategories: () => mockUseCategories(),
}))
jest.mock('#/lib/transactions/queries', () => ({
  useTransactionsView: () => mockUseTransactionsView(),
}))

const CATEGORIES = [
  makeCategory({ id: 'makan', name: 'Makan' }),
  makeCategory({ id: 'hiburan', name: 'Hiburan' }),
  makeCategory({ id: 'sewa', name: 'Sewa', kind: 'fixed' }),
]
const PERIOD = { start: '2026-12-01', today: '2026-12-21' }

function expense(overrides: Partial<TransactionRow>) {
  return makeRow({
    type: 'expense',
    categoryId: 'makan',
    occurredOn: '2026-12-10',
    ...overrides,
  })
}

function usageOf(
  rows: TransactionRow[],
  allocations: Array<{ categoryId: string; amount: number | null }> = [
    { categoryId: 'makan', amount: 100_000 },
  ],
) {
  return envelopeUsage({
    allocations,
    categories: CATEGORIES,
    rows,
    period: PERIOD,
  })
}

describe('envelopeUsage', () => {
  it('tepat 100% sudah habis; satu rupiah di bawahnya belum', () => {
    expect(usageOf([expense({ amount: 100_000 })])).toEqual([
      {
        categoryId: 'makan',
        allocated: 100_000,
        used: 100_000,
        remaining: 0,
        percent: 100,
        exhausted: true,
      },
    ])
    expect(usageOf([expense({ amount: 99_999 })])[0]).toMatchObject({
      remaining: 1,
      percent: 99,
      exhausted: false,
    })
  })

  it('di atas jatah: sisa negatif, persen > 100, tetap habis', () => {
    expect(
      usageOf([
        expense({ id: 'a', amount: 80_000 }),
        expense({ id: 'b', amount: 70_000 }),
      ])[0],
    ).toMatchObject({
      used: 150_000,
      remaining: -50_000,
      percent: 150,
      exhausted: true,
    })
  })

  it('penyesuaian, pemasukan, transfer, dan kategori lain tidak dihitung; berulang dihitung', () => {
    expect(
      usageOf([
        expense({ id: 'a', amount: 40_000, source: 'recurring' }),
        expense({ id: 'b', amount: 500_000, source: 'adjustment' }),
        makeRow({
          id: 'c',
          type: 'income',
          categoryId: 'makan',
          amount: 500_000,
          occurredOn: '2026-12-10',
        }),
        makeRow({
          id: 'd',
          type: 'transfer',
          categoryId: null,
          toAccountId: 'acc-2',
          amount: 500_000,
          occurredOn: '2026-12-10',
        }),
        expense({ id: 'e', categoryId: 'hiburan', amount: 500_000 }),
        expense({ id: 'f', categoryId: null, amount: 500_000 }),
      ])[0],
    ).toMatchObject({ used: 40_000, exhausted: false })
  })

  it('hanya [awal periode, hari ini]: hari ini dan hari pertama termasuk', () => {
    expect(
      usageOf([
        expense({ id: 'a', amount: 1_000, occurredOn: '2026-12-01' }),
        expense({ id: 'b', amount: 2_000, occurredOn: '2026-12-21' }),
        expense({ id: 'c', amount: 500_000, occurredOn: '2026-11-30' }),
        expense({ id: 'd', amount: 500_000, occurredOn: '2026-12-22' }),
      ])[0].used,
    ).toBe(3_000)
  })

  it('antrean dihitung; dihapus dan ditolak tanpa sampai ke server tidak', () => {
    expect(
      usageOf([
        expense({
          id: 'a',
          amount: 100_000,
          syncState: 'pending',
          onServer: false,
        }),
        expense({ id: 'b', amount: 500_000, deletedAt: '2026-12-11' }),
        expense({
          id: 'c',
          amount: 500_000,
          syncState: 'rejected',
          onServer: false,
        }),
      ])[0],
    ).toMatchObject({ used: 100_000, exhausted: true })
  })

  it('kategori tanpa jatah, jatah null, dan kategori tetap tidak masuk', () => {
    expect(
      usageOf(
        [expense({ amount: 1_000 }), expense({ categoryId: 'sewa' })],
        [
          { categoryId: 'makan', amount: null },
          { categoryId: 'sewa', amount: 200_000 },
          { categoryId: 'hilang', amount: 200_000 },
        ],
      ),
    ).toEqual([])
  })

  it('jatah 0 tidak pernah habis', () => {
    expect(
      usageOf(
        [expense({ amount: 1_000 })],
        [{ categoryId: 'makan', amount: 0 }],
      ),
    ).toEqual([
      {
        categoryId: 'makan',
        allocated: 0,
        used: 1_000,
        remaining: -1_000,
        percent: 0,
        exhausted: false,
      },
    ])
  })

  it('kategori fleksibel yang diarsipkan tetap dihitung', () => {
    expect(
      envelopeUsage({
        allocations: [{ categoryId: 'lama', amount: 10_000 }],
        categories: [
          makeCategory({ id: 'lama', archivedAt: '2026-12-05T00:00:00Z' }),
        ],
        rows: [expense({ categoryId: 'lama', amount: 10_000 })],
        period: PERIOD,
      }),
    ).toMatchObject([{ categoryId: 'lama', exhausted: true }])
  })

  it('paritas dengan U Beranda: Σ terpakai semua amplop = spentBeforeToday + spentToday', () => {
    const rows = [
      expense({ id: 'manual', amount: 11_000, occurredOn: '2026-12-01' }),
      expense({ id: 'hiburan', categoryId: 'hiburan', amount: 13_000 }),
      expense({ id: 'today', amount: 17_000, occurredOn: PERIOD.today }),
      expense({ id: 'rec-flex', amount: 19_000, source: 'recurring' }),
      expense({
        id: 'rec-fixed',
        categoryId: 'sewa',
        amount: 900_000,
        source: 'recurring',
      }),
      expense({ id: 'adj', amount: 900_000, source: 'adjustment' }),
      expense({ id: 'no-cat', categoryId: null, amount: 900_000 }),
      makeRow({
        id: 'transfer',
        type: 'transfer',
        categoryId: null,
        toAccountId: 'acc-2',
        amount: 900_000,
        occurredOn: '2026-12-10',
      }),
      makeRow({
        id: 'income',
        type: 'income',
        categoryId: null,
        amount: 900_000,
        occurredOn: '2026-12-10',
      }),
      expense({ id: 'deleted', amount: 900_000, deletedAt: '2026-12-11' }),
      expense({
        id: 'pending',
        amount: 23_000,
        syncState: 'pending',
        onServer: false,
      }),
      expense({
        id: 'rejected',
        amount: 900_000,
        syncState: 'rejected',
        onServer: false,
      }),
      expense({ id: 'before', amount: 900_000, occurredOn: '2026-11-30' }),
      expense({ id: 'after', amount: 900_000, occurredOn: '2026-12-22' }),
    ]
    const usage = usageOf(rows, [
      { categoryId: 'makan', amount: 1 },
      { categoryId: 'hiburan', amount: 1 },
    ])
    const spending = flexibleSpending(rows, CATEGORIES, {
      periodStart: PERIOD.start,
      today: PERIOD.today,
    })
    const used = usage.reduce((sum, item) => sum + item.used, 0)

    expect(used).toBe(11_000 + 13_000 + 17_000 + 19_000 + 23_000)
    expect(spending.spentToday).toBe(17_000)
    expect(used).toBe(spending.spentBeforeToday + spending.spentToday)
  })
})

describe('defaultAllocations', () => {
  it('hanya kategori fleksibel aktif dengan jatah default', () => {
    expect(
      defaultAllocations([
        makeCategory({ id: 'a', monthlyLimit: 100_000 }),
        makeCategory({ id: 'b', monthlyLimit: null }),
        makeCategory({ id: 'c', kind: 'fixed', monthlyLimit: 300_000 }),
        makeCategory({
          id: 'd',
          monthlyLimit: 400_000,
          archivedAt: '2026-10-01T00:00:00.000Z',
        }),
      ]),
    ).toEqual([{ categoryId: 'a', amount: 100_000 }])
  })
})

describe('useEnvelopeUsage', () => {
  function loaded(data: unknown) {
    return { data, isPending: false, isError: false }
  }

  function setup() {
    const client = new QueryClient()
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(
        AuthProvider,
        null,
        createElement(QueryClientProvider, { client }, children),
      )

    return renderHook(() => useEnvelopeUsage(), { wrapper })
  }

  beforeEach(() => {
    // 03:00Z = 10:00 WIB, 21 Des 2026.
    jest.useFakeTimers({ now: new Date('2026-12-21T03:00:00.000Z') })
    authStore.getState().setSession(makeSession('token'))
    mockUseCategories.mockReturnValue(
      loaded({
        categories: [
          makeCategory({ id: 'makan', monthlyLimit: 50_000 }),
          makeCategory({ id: 'hiburan', monthlyLimit: 500_000 }),
        ],
        source: 'network',
      }),
    )
    mockUseTransactionsView.mockReturnValue(
      loaded([
        expense({ id: 'a', amount: 60_000, occurredOn: '2026-12-21' }),
        expense({
          id: 'b',
          categoryId: 'hiburan',
          amount: 60_000,
          occurredOn: '2026-12-21',
        }),
      ]),
    )
  })

  afterEach(() => {
    jest.useRealTimers()
    authStore.setState(defaultInitState)
    jest.clearAllMocks()
  })

  it('periode berjalan: jatah dari anggaran, kategori habis terkumpul', () => {
    mockUseBudget.mockReturnValue(
      loaded({
        budget: makeBudget({
          periodStart: '2026-12-01',
          periodEnd: '2026-12-31',
          totalDays: 31,
          allocations: [
            { categoryId: 'makan', amount: 200_000 },
            { categoryId: 'hiburan', amount: 60_000 },
          ],
        }),
        source: 'server',
      }),
    )

    const { result } = setup()

    expect(result.current.isPending).toBe(false)
    expect(result.current.usage).toMatchObject([
      { categoryId: 'makan', used: 60_000, exhausted: false },
      { categoryId: 'hiburan', used: 60_000, exhausted: true },
    ])
    expect([...result.current.exhaustedCategoryIds]).toEqual(['hiburan'])
  })

  it('periode anggaran sudah lewat (offline): jatah default kategori untuk periode baru', () => {
    mockUseBudget.mockReturnValue(
      loaded({
        budget: makeBudget({
          allocations: [{ categoryId: 'hiburan', amount: 60_000 }],
        }),
        source: 'cache',
      }),
    )

    const { result } = setup()

    expect([...result.current.exhaustedCategoryIds]).toEqual(['makan'])
  })

  it('data belum siap: kosong dan pending', () => {
    mockUseBudget.mockReturnValue({ data: undefined, isPending: true })

    const { result } = setup()

    expect(result.current).toMatchObject({ usage: [], isPending: true })
    expect(result.current.exhaustedCategoryIds.size).toBe(0)
  })
})
