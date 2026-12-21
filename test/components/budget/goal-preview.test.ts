import {
  EMPTY_GOAL_VALUES,
  previewGoal,
  rejectionMessage,
  validateGoalForm,
} from '#/components/budget/goal-preview'
import type {
  GoalContext,
  GoalFormValues,
} from '#/components/budget/goal-preview'

const CONTEXT: GoalContext = {
  income: 5_000_000,
  fixedTotal: 3_500_000,
  today: '2026-01-10',
  periodStartDay: 1,
}

const SAVINGS: GoalFormValues = {
  type: 'savings',
  name: 'Liburan',
  targetAmount: 10_000_000,
  savedAmount: null,
  deadline: '2026-06-30',
}

describe('previewGoal', () => {
  it('menghitung kebutuhan per bulan dibulatkan ke atas (D-04)', () => {
    // Jan–Jun = 6 periode; 10.000.000 / 6 = 1.666.666,67 → 1.666.667.
    expect(previewGoal(SAVINGS, { ...CONTEXT, income: 20_000_000 })).toEqual({
      type: 'savings',
      monthlyNeed: 1_666_667,
      monthsLeft: 6,
      rejected: false,
      maxRealistic: 16_500_000,
    })
  })

  it('menolak target tak realistis dan memberi jumlah maksimum (BR-5)', () => {
    expect(previewGoal(SAVINGS, CONTEXT)).toMatchObject({
      rejected: true,
      maxRealistic: 1_500_000,
    })
  })

  it('target yang tepat sama dengan P − T tidak ditolak', () => {
    expect(
      previewGoal({ ...SAVINGS, targetAmount: 9_000_000 }, CONTEXT),
    ).toMatchObject({ monthlyNeed: 1_500_000, rejected: false })
  })

  it('melewati BR-5 bila pemasukan belum diisi (A-20)', () => {
    expect(previewGoal(SAVINGS, { ...CONTEXT, income: null })).toMatchObject({
      rejected: null,
      maxRealistic: null,
    })
  })

  it('terkumpul yang sudah cukup berarti kebutuhan 0', () => {
    expect(
      previewGoal({ ...SAVINGS, savedAmount: 12_000_000 }, CONTEXT),
    ).toMatchObject({ monthlyNeed: 0, rejected: false })
  })

  it('batas belanja menurunkan F menjadi min(C, P − T)', () => {
    const cap: GoalFormValues = {
      ...SAVINGS,
      type: 'spending_cap',
      targetAmount: 1_000_000,
    }

    expect(previewGoal(cap, CONTEXT)).toEqual({
      type: 'spending_cap',
      flexibleFund: 1_000_000,
    })
    expect(previewGoal({ ...cap, targetAmount: 9_000_000 }, CONTEXT)).toEqual({
      type: 'spending_cap',
      flexibleFund: 1_500_000,
    })
    expect(previewGoal(cap, { ...CONTEXT, income: null })).toEqual({
      type: 'spending_cap',
      flexibleFund: null,
    })
  })

  it('null bila isian belum cukup atau di luar jangkauan engine', () => {
    expect(previewGoal(EMPTY_GOAL_VALUES, CONTEXT)).toBeNull()
    expect(previewGoal({ ...SAVINGS, deadline: '' }, CONTEXT)).toBeNull()
    expect(
      previewGoal({ ...SAVINGS, deadline: '1999-12-31' }, CONTEXT),
    ).toBeNull()
    expect(
      previewGoal(
        { ...SAVINGS, targetAmount: Number.MAX_SAFE_INTEGER },
        { ...CONTEXT, income: Number.MAX_SAFE_INTEGER, fixedTotal: -1 },
      ),
    ).toBeNull()
  })
})

describe('rejectionMessage', () => {
  it('memuat jumlah maksimum', () => {
    expect(rejectionMessage(1_500_000)).toMatch(/Maksimal Rp\s1\.500\.000/)
  })
})

describe('validateGoalForm', () => {
  it('menghasilkan input tabungan lengkap', () => {
    expect(
      validateGoalForm(
        { ...SAVINGS, name: ' Liburan ' },
        { ...CONTEXT, income: 20_000_000 },
      ),
    ).toEqual({
      ok: true,
      input: {
        type: 'savings',
        name: 'Liburan',
        targetAmount: 10_000_000,
        savedAmount: 0,
        deadline: '2026-06-30',
      },
    })
  })

  it('batas belanja tanpa tenggat dan tanpa terkumpul', () => {
    expect(
      validateGoalForm(
        {
          type: 'spending_cap',
          name: 'Jajan',
          targetAmount: 800_000,
          savedAmount: 5,
          deadline: '2026-06-30',
        },
        CONTEXT,
      ),
    ).toEqual({
      ok: true,
      input: {
        type: 'spending_cap',
        name: 'Jajan',
        targetAmount: 800_000,
        deadline: null,
      },
    })
  })

  it('mengumpulkan error per field', () => {
    const result = validateGoalForm(EMPTY_GOAL_VALUES, CONTEXT)

    expect(result).toEqual({
      ok: false,
      errors: {
        name: 'Nama target wajib diisi.',
        targetAmount: 'Isi jumlah target, minimal Rp 1.',
        deadline: 'Pilih tenggat yang valid.',
      },
    })
  })

  it('menolak nama terlalu panjang dan tenggat lampau', () => {
    const result = validateGoalForm(
      { ...SAVINGS, name: 'x'.repeat(51), deadline: '2026-01-09' },
      CONTEXT,
    )

    expect(result).toMatchObject({
      ok: false,
      errors: {
        name: expect.stringMatching(/maksimal 50/i),
        deadline: 'Tenggat tidak boleh sebelum hari ini.',
      },
    })
  })

  it('tenggat hari ini diterima', () => {
    expect(
      validateGoalForm(
        { ...SAVINGS, deadline: '2026-01-10', targetAmount: 1_000 },
        CONTEXT,
      ),
    ).toMatchObject({ ok: true })
  })

  it('target batas belanja menolak nominal kosong dengan kalimat sendiri', () => {
    expect(
      validateGoalForm(
        { ...EMPTY_GOAL_VALUES, type: 'spending_cap', name: 'Jajan' },
        CONTEXT,
      ),
    ).toEqual({
      ok: false,
      errors: { targetAmount: 'Isi batas belanja, minimal Rp 1.' },
    })
  })

  it('memblokir target yang ditolak BR-5', () => {
    expect(validateGoalForm(SAVINGS, CONTEXT)).toEqual({
      ok: false,
      errors: { targetAmount: 'Perkecil target atau perpanjang tenggat.' },
    })
  })

  it('mengembalikan error form saat engine tak bisa menghitung', () => {
    expect(
      validateGoalForm(
        { ...SAVINGS, targetAmount: Number.MAX_SAFE_INTEGER },
        { ...CONTEXT, income: Number.MAX_SAFE_INTEGER, fixedTotal: -1 },
      ),
    ).toMatchObject({ ok: false, errors: { form: expect.any(String) } })
  })
})
