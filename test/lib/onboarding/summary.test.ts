import { buildOnboardingSummary } from '#/lib/onboarding/summary'

import { makeBudget } from '../budgets/fixtures'
import { makeGoal } from '../goals/fixtures'

const base = { today: '2026-11-01', periodStartDay: 1 }

describe('buildOnboardingSummary', () => {
  it('contoh PRD: P 8 jt, T 3 jt, S 1,5 jt → F 3,5 jt dan B_h 116.666 di hari pertama 30 hari', () => {
    const summary = buildOnboardingSummary({
      ...base,
      budget: makeBudget(),
      // 3 jt dalam 2 periode (Nov, Des) → S = 1,5 jt.
      goals: [makeGoal({ targetAmount: 3_000_000, deadline: '2026-12-31' })],
    })

    expect(summary).toMatchObject({
      ready: true,
      savings: 1_500_000,
      flexibleFund: 3_500_000,
      dailyLimit: 116_666,
      daysLeft: 30,
      rejected: false,
      goalName: 'Dana darurat',
    })
  })

  it('tanpa target: S = 0 dan F = P − T', () => {
    const summary = buildOnboardingSummary({
      ...base,
      budget: makeBudget(),
      goals: [],
    })

    expect(summary).toMatchObject({
      ready: true,
      savings: 0,
      flexibleFund: 5_000_000,
      goalName: null,
    })
  })

  it('target tabungan melebihi P − T: ditolak dengan batas maksimal (BR-5)', () => {
    const summary = buildOnboardingSummary({
      ...base,
      budget: makeBudget(),
      goals: [makeGoal({ targetAmount: 12_000_000, deadline: '2026-12-31' })],
    })

    expect(summary).toMatchObject({
      ready: true,
      rejected: true,
      maxRealistic: 5_000_000,
      flexibleFund: -1_000_000,
    })
  })

  it('pemasukan belum diisi (atau belum ada anggaran): B_h belum tersedia', () => {
    expect(
      buildOnboardingSummary({ ...base, budget: null, goals: [] }),
    ).toEqual({ ready: false })
    expect(
      buildOnboardingSummary({
        ...base,
        budget: makeBudget({ income: null }),
        goals: [],
      }),
    ).toEqual({ ready: false })
  })

  it('batas belanja utama membatasi F ke nilai batas', () => {
    const summary = buildOnboardingSummary({
      ...base,
      budget: makeBudget(),
      goals: [
        makeGoal({
          type: 'spending_cap',
          targetAmount: 2_000_000,
          deadline: null,
        }),
      ],
    })

    expect(summary).toMatchObject({ ready: true, flexibleFund: 2_000_000 })
  })
})
