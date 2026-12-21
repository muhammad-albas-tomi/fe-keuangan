import {
  diffGoal,
  editContext,
  goalContext,
  sortActiveGoals,
  toGoalFormValues,
} from '#/routes/(authenticated)/goals/-components/goal-values'

import { makeBudget } from '../../lib/budgets/fixtures'
import { makeGoal } from '../../lib/goals/fixtures'

describe('goalContext', () => {
  it('hari ini mengikuti zona waktu pengguna, bukan UTC', () => {
    // 20:00 UTC 21 Des = 03:00 WIB 22 Des.
    const now = new Date('2026-12-21T20:00:00Z')

    expect(
      goalContext(null, { timezone: 'Asia/Jakarta', periodStartDay: 25 }, now)
        .today,
    ).toBe('2026-12-22')
    expect(
      goalContext(
        null,
        { timezone: 'America/New_York', periodStartDay: 1 },
        now,
      ).today,
    ).toBe('2026-12-21')
  })

  it('tanpa anggaran: pemasukan null sehingga BR-5 dilewati', () => {
    const context = goalContext(null, null, new Date('2026-12-21T03:00:00Z'))

    expect(context).toEqual({
      income: null,
      fixedTotal: 0,
      today: '2026-12-21',
      periodStartDay: 1,
    })
  })

  it('memakai pemasukan dan tagihan dari anggaran', () => {
    const context = goalContext(makeBudget(), null)

    expect(context.income).toBe(8_000_000)
    expect(context.fixedTotal).toBe(3_000_000)
  })
})

describe('editContext', () => {
  const context = {
    income: null,
    fixedTotal: 0,
    today: '2026-12-21',
    periodStartDay: 1,
  }
  const expired = makeGoal({ deadline: '2026-11-30' })

  it('tenggat lampau yang tidak diubah tidak memblokir pengubahan lain', () => {
    expect(editContext(expired, '2026-11-30', context).today).toBe('2026-11-30')
  })

  it('tenggat yang diubah (atau belum lewat) memakai hari ini yang sebenarnya', () => {
    expect(editContext(expired, '2026-11-15', context)).toBe(context)
    expect(
      editContext(makeGoal({ deadline: '2027-02-28' }), '2027-02-28', context),
    ).toBe(context)
  })
})

describe('diffGoal', () => {
  const goal = makeGoal({ savedAmount: 500_000 })
  const input = {
    type: 'savings' as const,
    name: goal.name,
    targetAmount: goal.targetAmount,
    savedAmount: 500_000,
    deadline: goal.deadline,
  }

  it('tanpa perubahan menghasilkan patch kosong', () => {
    expect(diffGoal(goal, input)).toEqual({})
  })

  it('hanya mengirim field yang berubah', () => {
    expect(
      diffGoal(goal, { ...input, name: 'Liburan', savedAmount: 700_000 }),
    ).toEqual({ name: 'Liburan', savedAmount: 700_000 })
    expect(diffGoal(goal, { ...input, deadline: '2027-06-30' })).toEqual({
      deadline: '2027-06-30',
    })
  })

  it('batas belanja tidak pernah mengirim savedAmount atau deadline', () => {
    const cap = makeGoal({
      type: 'spending_cap',
      savedAmount: 0,
      deadline: null,
      targetAmount: 1_000_000,
    })

    expect(
      diffGoal(cap, {
        type: 'spending_cap',
        name: cap.name,
        targetAmount: 1_500_000,
        deadline: null,
      }),
    ).toEqual({ targetAmount: 1_500_000 })
  })
})

describe('toGoalFormValues / sortActiveGoals', () => {
  it('batas belanja tanpa terkumpul dan tenggat', () => {
    expect(
      toGoalFormValues(
        makeGoal({ type: 'spending_cap', savedAmount: 0, deadline: null }),
      ),
    ).toMatchObject({ savedAmount: null, deadline: '' })
  })

  it('target utama di depan, sisanya tetap berurutan', () => {
    const goals = [
      makeGoal({ id: 'a', isPrimary: false }),
      makeGoal({ id: 'b', isPrimary: true }),
      makeGoal({ id: 'c', isPrimary: false }),
    ]

    expect(sortActiveGoals(goals).map((goal) => goal.id)).toEqual([
      'b',
      'a',
      'c',
    ])
  })
})
