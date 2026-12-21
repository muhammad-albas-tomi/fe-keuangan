import { newFixedItemDraft } from '#/components/budget'
import {
  fixedItemsSignature,
  toFixedItemsErrors,
} from '#/lib/onboarding/fixed-items'
import {
  diffGoal,
  findOnboardingGoal,
  goalToFormValues,
  toGoalFormErrors,
} from '#/lib/onboarding/goal'

import { makeGoal } from '../goals/fixtures'

describe('fixedItemsSignature', () => {
  const sewa = { name: 'Sewa', amount: 2_000_000, categoryId: null, dueDay: 1 }
  const listrik = {
    name: 'Listrik',
    amount: 500_000,
    categoryId: 'c',
    dueDay: null,
  }

  it('tidak bergantung pada urutan (server mengurutkan ulang butir)', () => {
    expect(fixedItemsSignature([sewa, listrik])).toBe(
      fixedItemsSignature([listrik, sewa]),
    )
  })

  it('berbeda bila nominal, kategori, atau jatuh tempo berubah', () => {
    const base = fixedItemsSignature([sewa])

    expect(fixedItemsSignature([{ ...sewa, amount: 1 }])).not.toBe(base)
    expect(fixedItemsSignature([{ ...sewa, categoryId: 'x' }])).not.toBe(base)
    expect(fixedItemsSignature([{ ...sewa, dueDay: 2 }])).not.toBe(base)
  })
})

describe('toFixedItemsErrors', () => {
  it('indeks server dipetakan ke kunci isian; error kategori jadi pesan nama', () => {
    const drafts = [newFixedItemDraft(), newFixedItemDraft()]
    const result = toFixedItemsErrors(
      {
        fixedItems: {
          1: { amount: 'terlalu besar' },
          0: { categoryId: 'kategori tidak valid' },
        },
        fixedItemsTotal: 'total terlalu besar',
      },
      drafts,
    )

    expect(result.byKey).toEqual({
      [drafts[0].key]: { name: 'kategori tidak valid' },
      [drafts[1].key]: { amount: 'terlalu besar' },
    })
    expect(result.form).toBe('total terlalu besar')
  })

  it('indeks di luar isian diabaikan dan galat form dibawa', () => {
    expect(
      toFixedItemsErrors(
        { fixedItems: { 5: { name: 'x' } }, form: 'gagal' },
        [],
      ),
    ).toEqual({ form: 'gagal' })
  })
})

describe('goal helpers', () => {
  it('findOnboardingGoal: utama dulu, lalu tabungan aktif pertama; abaikan arsip dan batas belanja', () => {
    const first = makeGoal({ id: 'a', isPrimary: false })
    const primary = makeGoal({ id: 'b' })

    expect(findOnboardingGoal([first, primary])?.id).toBe('b')
    expect(findOnboardingGoal([first])?.id).toBe('a')
    expect(
      findOnboardingGoal([
        makeGoal({ archivedAt: '2026-11-02T00:00:00.000Z' }),
        makeGoal({ type: 'spending_cap', deadline: null }),
      ]),
    ).toBeNull()
  })

  it('diffGoal hanya mengirim field berubah dan menaikkan target non-utama', () => {
    const goal = makeGoal({ savedAmount: 100_000 })
    const values = goalToFormValues(goal)

    expect(values.savedAmount).toBe(100_000)
    expect(
      diffGoal(goal, {
        type: 'savings',
        name: goal.name,
        targetAmount: goal.targetAmount,
        savedAmount: 100_000,
        deadline: goal.deadline,
      }),
    ).toEqual({})
    expect(
      diffGoal(makeGoal({ isPrimary: false }), {
        type: 'savings',
        name: 'Baru',
        targetAmount: 4_000_000,
        savedAmount: 0,
        deadline: '2027-03-31',
      }),
    ).toEqual({
      name: 'Baru',
      targetAmount: 4_000_000,
      deadline: '2027-03-31',
      isPrimary: true,
    })
  })

  it('toGoalFormErrors memindahkan error type ke form', () => {
    expect(toGoalFormErrors({ type: 'salah', name: 'n' })).toEqual({
      name: 'n',
      form: 'salah',
    })
    expect(toGoalFormErrors({ targetAmount: 't' })).toEqual({
      targetAmount: 't',
    })
  })
})
