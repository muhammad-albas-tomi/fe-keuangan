import { flexibleFund, savingsNeed } from '#/shared/budget-engine/budget-engine'
import type { LocalDate } from '#/shared/budget-engine/budget-engine'
import type { GoalCreateInput, GoalType } from '#/types/api/goal'
import { formatRupiah } from '#/utils/rupiah'

export const GOAL_NAME_MAX_LENGTH = 50
const MIN_DATE: LocalDate = '2000-01-01'
const LOCAL_DATE = /^\d{4}-\d{2}-\d{2}$/

export type GoalFormValues = {
  type: GoalType
  name: string
  /** X (tabungan) atau C (batas belanja); `null` selama kosong. */
  targetAmount: number | null
  /** Hanya tabungan; `null` dianggap 0. */
  savedAmount: number | null
  /** `YYYY-MM-DD` dari `<input type="date">`, '' bila kosong. */
  deadline: string
}

export type GoalFormField = 'name' | 'targetAmount' | 'savedAmount' | 'deadline'

/** `form` = error yang tidak milik satu field (mis. `goalUnrealistic`). */
export type GoalFormErrors = Partial<Record<GoalFormField | 'form', string>>

/** Konteks hitungan; semua dari anggaran periode berjalan. */
export type GoalContext = {
  /** P; `null` bila belum diisi (BR-5 dilewati, A-20). */
  income: number | null
  /** T. */
  fixedTotal: number
  today: LocalDate
  periodStartDay: number
}

export type GoalPreview =
  | {
      type: 'savings'
      monthlyNeed: number
      monthsLeft: number
      /** BR-5: kebutuhan > P − T. `null` bila `income` belum ada. */
      rejected: boolean | null
      maxRealistic: number | null
    }
  | {
      type: 'spending_cap'
      /** F bila target ini jadi utama; `null` bila `income` belum ada. */
      flexibleFund: number | null
    }

export const EMPTY_GOAL_VALUES: GoalFormValues = {
  type: 'savings',
  name: '',
  targetAmount: null,
  savedAmount: null,
  deadline: '',
}

function isValidDeadline(deadline: string) {
  return LOCAL_DATE.test(deadline) && deadline >= MIN_DATE
}

/**
 * Pratinjau lewat engine (D-03, D-04, BR-5). `null` bila isian belum cukup
 * atau di luar jangkauan engine; pratinjau tidak pernah melempar.
 */
export function previewGoal(
  values: GoalFormValues,
  context: GoalContext,
): GoalPreview | null {
  const { targetAmount } = values

  if (targetAmount === null || targetAmount < 1) return null

  try {
    if (values.type === 'spending_cap') {
      return {
        type: 'spending_cap',
        flexibleFund:
          context.income === null
            ? null
            : flexibleFund({
                income: context.income,
                fixedTotal: context.fixedTotal,
                primaryGoal: { type: 'spending_cap', cap: targetAmount },
              }).F,
      }
    }

    if (!isValidDeadline(values.deadline)) return null

    const { amount, monthsLeft } = savingsNeed({
      targetAmount,
      savedAmount: values.savedAmount ?? 0,
      deadline: values.deadline,
      today: context.today,
      periodStartDay: context.periodStartDay,
    })

    if (context.income === null) {
      return {
        type: 'savings',
        monthlyNeed: amount,
        monthsLeft,
        rejected: null,
        maxRealistic: null,
      }
    }

    const fund = flexibleFund({
      income: context.income,
      fixedTotal: context.fixedTotal,
      primaryGoal: { type: 'savings', monthlyNeed: amount },
    })

    return {
      type: 'savings',
      monthlyNeed: amount,
      monthsLeft,
      rejected: fund.rejected,
      maxRealistic: fund.maxRealistic,
    }
  } catch (error) {
    // Hanya RangeError engine (nominal/tanggal di luar jangkauan).
    if (error instanceof RangeError) return null

    throw error
  }
}

/** Kalimat penolakan BR-5 (F03-5) dengan jumlah maksimum. */
export function rejectionMessage(maxRealistic: number): string {
  return `Terlalu besar untuk pemasukan dan tagihan saat ini. Maksimal ${formatRupiah(maxRealistic)} per bulan.`
}

export function validateGoalForm(
  values: GoalFormValues,
  context: GoalContext,
):
  { ok: true; input: GoalCreateInput } | { ok: false; errors: GoalFormErrors } {
  const errors: GoalFormErrors = {}
  const name = values.name.trim()
  const savings = values.type === 'savings'

  if (name === '') {
    errors.name = 'Nama target wajib diisi.'
  } else if (name.length > GOAL_NAME_MAX_LENGTH) {
    errors.name = `Nama maksimal ${GOAL_NAME_MAX_LENGTH} karakter.`
  }

  if (values.targetAmount === null || values.targetAmount < 1) {
    errors.targetAmount = savings
      ? 'Isi jumlah target, minimal Rp 1.'
      : 'Isi batas belanja, minimal Rp 1.'
  }

  if (savings) {
    if (!isValidDeadline(values.deadline)) {
      errors.deadline = 'Pilih tenggat yang valid.'
    } else if (values.deadline < context.today) {
      errors.deadline = 'Tenggat tidak boleh sebelum hari ini.'
    }
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors }

  const targetAmount = values.targetAmount as number

  if (!savings) {
    return {
      ok: true,
      input: { type: 'spending_cap', name, targetAmount, deadline: null },
    }
  }

  const preview = previewGoal(values, context)

  if (preview === null) {
    return {
      ok: false,
      errors: {
        form: 'Nominal atau tenggat di luar batas yang bisa dihitung.',
      },
    }
  }

  if (preview.type === 'savings' && preview.rejected) {
    return {
      ok: false,
      errors: {
        targetAmount: 'Perkecil target atau perpanjang tenggat.',
      },
    }
  }

  return {
    ok: true,
    input: {
      type: 'savings',
      name,
      targetAmount,
      savedAmount: values.savedAmount ?? 0,
      deadline: values.deadline,
    },
  }
}
