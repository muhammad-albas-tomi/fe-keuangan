import { filterGoals, findPrimaryGoal, upsertGoal } from '#/lib/goals/select'

import { makeGoal } from './fixtures'

const ARCHIVED = '2026-12-01T03:00:00.000Z'

describe('lib/goals/select', () => {
  it('upsertGoal: mengganti yang ada di tempat, menambah yang baru di akhir', () => {
    const a = makeGoal({ id: 'a' })
    const b = makeGoal({ id: 'b', isPrimary: false })

    expect(upsertGoal([a, b], { ...a, name: 'Baru' })).toEqual([
      { ...a, name: 'Baru' },
      b,
    ])
    expect(upsertGoal([a], b).map((goal) => goal.id)).toEqual(['a', 'b'])
  })

  it('filterGoals: aktif, diarsipkan, semua', () => {
    const active = makeGoal({ id: 'a' })
    const archived = makeGoal({ id: 'b', archivedAt: ARCHIVED })
    const goals = [active, archived]

    expect(filterGoals(goals, 'active')).toEqual([active])
    expect(filterGoals(goals, 'archived')).toEqual([archived])
    expect(filterGoals(goals, 'all')).toEqual(goals)
  })

  it('findPrimaryGoal: hanya yang aktif; null bila tidak ada', () => {
    const primary = makeGoal({ id: 'a' })

    expect(
      findPrimaryGoal([
        makeGoal({ id: 'x', archivedAt: ARCHIVED }),
        makeGoal({ id: 'y', isPrimary: false }),
        primary,
      ]),
    ).toBe(primary)
    expect(findPrimaryGoal([makeGoal({ archivedAt: ARCHIVED })])).toBeNull()
    expect(findPrimaryGoal([])).toBeNull()
  })
})
