import {
  buildBudgetView,
  formatPeriod,
} from '#/routes/(authenticated)/budget/-components/budget-view'

import { makeBudget } from '../../lib/budgets/fixtures'
import { makeGoal } from '../../lib/goals/fixtures'
import { makeCategory, makeRow } from '../../lib/transactions/fixtures'

const flexible = makeCategory({ id: 'makan' })
const fixed = makeCategory({ id: 'sewa', kind: 'fixed' })

function view(overrides: Partial<Parameters<typeof buildBudgetView>[0]> = {}) {
  return buildBudgetView({
    budget: makeBudget(),
    primaryGoal: null,
    categories: [flexible, fixed],
    rows: [],
    today: '2026-11-10',
    periodStartDay: 1,
    ...overrides,
  })
}

describe('buildBudgetView', () => {
  it('periode berjalan: F dan S dari server, B_h dari U fleksibel saja', () => {
    const result = view({
      rows: [
        makeRow({
          categoryId: 'makan',
          amount: 100_000,
          occurredOn: '2026-11-05',
        }),
        // Kategori tetap dan penyesuaian saldo tidak masuk U (BR-2, D-10).
        makeRow({
          id: 'tx-2',
          categoryId: 'sewa',
          amount: 3_000_000,
          occurredOn: '2026-11-05',
        }),
        makeRow({
          id: 'tx-3',
          categoryId: null,
          source: 'adjustment',
          amount: 900_000,
          occurredOn: '2026-11-05',
        }),
      ],
    })

    expect(result.period).toMatchObject({ projected: false, daysLeft: 21 })
    expect(result.fund).toBe(3_500_000)
    expect(result.savings).toBe(1_500_000)
    // (3.500.000 − 100.000) / 21 hari
    expect(result.daily?.limit).toBe(161_904)
    expect(result.transition).toBe(false)
  })

  it('B_h null selama pengeluaran belum terbaca, F tetap ada', () => {
    const result = view({ rows: undefined })

    expect(result.daily).toBeNull()
    expect(result.fund).toBe(3_500_000)
  })

  it('pemasukan belum diisi: tanpa F dan B_h', () => {
    const result = view({
      budget: makeBudget({
        income: null,
        flexibleFund: null,
        maxRealistic: null,
      }),
    })

    expect(result.fund).toBeNull()
    expect(result.daily).toBeNull()
  })

  it('periode sudah lewat: proyeksi periode berikutnya dengan S dihitung ulang', () => {
    const result = view({
      budget: makeBudget({
        periodStart: '2026-10-01',
        periodEnd: '2026-10-31',
      }),
      primaryGoal: makeGoal({
        targetAmount: 3_000_000,
        savedAmount: 0,
        deadline: '2027-02-28',
      }),
    })

    expect(result.period).toMatchObject({
      start: '2026-11-01',
      end: '2026-11-30',
      projected: true,
    })
    // 3.000.000 dalam 4 periode (Nov..Feb) = 750.000/bulan.
    expect(result.savings).toBe(750_000)
    expect(result.fund).toBe(4_250_000)
    expect(result.daily?.limit).toBe(202_380)
    expect(result.daily?.projected).toBe(true)
  })

  it('proyeksi dengan batas belanja: S = 0 dan F = min(C, P − T)', () => {
    const result = view({
      budget: makeBudget({
        periodStart: '2026-10-01',
        periodEnd: '2026-10-31',
      }),
      primaryGoal: makeGoal({
        type: 'spending_cap',
        targetAmount: 2_000_000,
        deadline: null,
      }),
    })

    expect(result.savings).toBe(0)
    expect(result.fund).toBe(2_000_000)
  })

  it('periode transisi: lebih pendek dari periode alami menurut tanggal mulai', () => {
    const transition = view({
      budget: makeBudget({
        periodStart: '2026-11-08',
        periodEnd: '2026-11-30',
        totalDays: 23,
      }),
    })

    expect(transition.transition).toBe(true)
    expect(transition.period.totalDays).toBe(23)
    // Tanggal mulai 25: periode 25 Okt – 24 Nov adalah periode alami.
    expect(
      view({
        budget: makeBudget({
          periodStart: '2026-10-25',
          periodEnd: '2026-11-24',
          totalDays: 31,
        }),
        periodStartDay: 25,
      }).transition,
    ).toBe(false)
  })
})

describe('formatPeriod', () => {
  it('menampilkan rentang dengan tahun akhir', () => {
    expect(formatPeriod('2026-12-21', '2027-01-20')).toBe(
      '21 Des – 20 Jan 2027',
    )
  })
})
