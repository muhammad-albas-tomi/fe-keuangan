import { deriveOnboardingProgress } from '#/lib/onboarding/progress'

import { makeAccount } from '../accounts/fixtures'
import { makeBudget } from '../budgets/fixtures'
import { makeGoal } from '../goals/fixtures'

describe('deriveOnboardingProgress', () => {
  it('pengguna baru: langkah 1 berikutnya, semua kosong', () => {
    const progress = deriveOnboardingProgress({
      budget: null,
      goals: [],
      accounts: [],
    })

    expect(progress.done).toEqual({ 1: false, 2: false, 3: false, 4: false })
    expect(progress.nextStep).toBe(1)
  })

  it('langkah berikutnya = langkah pertama yang kosong, bukan yang terakhir diisi', () => {
    const progress = deriveOnboardingProgress({
      budget: makeBudget(),
      goals: [],
      accounts: [makeAccount()],
    })

    expect(progress.done).toEqual({ 1: true, 2: true, 3: false, 4: true })
    expect(progress.nextStep).toBe(3)
  })

  it('anggaran ada tapi pemasukan null: langkah 1 masih kosong', () => {
    const progress = deriveOnboardingProgress({
      budget: makeBudget({ income: null, fixedItems: [], fixedTotal: 0 }),
      goals: [],
      accounts: [],
    })

    expect(progress.done[1]).toBe(false)
    expect(progress.done[2]).toBe(false)
  })

  it('target diarsipkan, batas belanja, dan akun diarsipkan tidak dihitung', () => {
    const progress = deriveOnboardingProgress({
      budget: makeBudget(),
      goals: [
        makeGoal({ id: 'g1', archivedAt: '2026-11-02T00:00:00.000Z' }),
        makeGoal({ id: 'g2', type: 'spending_cap', deadline: null }),
      ],
      accounts: [makeAccount({ archivedAt: '2026-11-02T00:00:00.000Z' })],
    })

    expect(progress.done[3]).toBe(false)
    expect(progress.done[4]).toBe(false)
  })

  it('semua terisi: nextStep null', () => {
    const progress = deriveOnboardingProgress({
      budget: makeBudget(),
      goals: [makeGoal()],
      accounts: [makeAccount()],
    })

    expect(progress.nextStep).toBeNull()
  })
})
