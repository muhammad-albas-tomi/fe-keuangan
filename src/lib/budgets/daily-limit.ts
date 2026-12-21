import {
  dailyLimit,
  flexibleFund,
  periodAfter,
  periodFor,
  periodProgress,
  savingsNeed,
} from '#/shared/budget-engine/budget-engine'
import type {
  LocalDate,
  PrimaryGoal,
  Status,
} from '#/shared/budget-engine/budget-engine'
import type { BudgetDto } from '#/types/api/budget'
import type { GoalDto } from '#/types/api/goal'

/** Periode yang dipakai tampilan batas harian. */
export type BudgetPeriod = {
  start: LocalDate
  end: LocalDate
  totalDays: number
  /** N: hari ini sampai akhir periode, inklusif. */
  daysLeft: number
  /** `true`: periode belum ada di server, diturunkan dari periode terakhir (§3.5). */
  projected: boolean
}

export type DailyLimitView = {
  limit: number
  remainingToday: number
  remainingPeriod: number
  status: Status
  initialPlan: number
  daysLeft: number
  projected: boolean
}

/** Pengeluaran fleksibel pada periode yang dipakai tampilan (BR-2). */
export type PeriodSpending = {
  /** U_prev: dari awal periode sampai kemarin. */
  spentBeforeToday: number
  /** s: hari ini. */
  spentToday: number
}

/** Target yang sedang diisi pengguna (belum tentu tersimpan). */
export type GoalDraft =
  | {
      type: 'savings'
      targetAmount: number
      savedAmount: number
      deadline: LocalDate
    }
  | { type: 'spending_cap'; targetAmount: number }

function toDraft(goal: GoalDto | null): GoalDraft | null {
  if (goal === null) return null
  if (goal.type === 'spending_cap') {
    return { type: 'spending_cap', targetAmount: goal.targetAmount }
  }
  if (goal.deadline === null) {
    throw new RangeError('target tabungan wajib punya deadline')
  }

  return {
    type: 'savings',
    targetAmount: goal.targetAmount,
    savedAmount: goal.savedAmount,
    deadline: goal.deadline,
  }
}

/** `PrimaryGoal` engine dari target; S dihitung dari sisa kebutuhan hari ini (K-6a). */
function toPrimaryGoal(
  goal: GoalDraft | null,
  today: LocalDate,
  periodStartDay: number,
): PrimaryGoal {
  if (goal === null) return null
  if (goal.type === 'spending_cap') {
    return { type: 'spending_cap', cap: goal.targetAmount }
  }

  return {
    type: 'savings',
    monthlyNeed: savingsNeed({
      targetAmount: goal.targetAmount,
      savedAmount: goal.savedAmount,
      deadline: goal.deadline,
      today,
      periodStartDay,
    }).amount,
  }
}

/**
 * Periode yang menjadi dasar tampilan hari ini. Bila `today` masih di dalam
 * `budget`, itu periodenya. Bila sudah lewat (aplikasi belum bisa menanyakan
 * server, mis. offline), periode berikutnya diturunkan seperti server
 * menyalinnya (K-5a): `periodAfter`, atau `periodFor` bila hari ini sudah
 * melewati periode itu juga.
 */
export function resolveBudgetPeriod(input: {
  budget: Pick<BudgetDto, 'periodStart' | 'periodEnd'>
  today: LocalDate
  periodStartDay: number
}): BudgetPeriod {
  const { budget, today, periodStartDay } = input

  if (today <= budget.periodEnd) {
    return {
      start: budget.periodStart,
      end: budget.periodEnd,
      ...periodProgress({
        today,
        start: budget.periodStart,
        end: budget.periodEnd,
      }),
      projected: false,
    }
  }

  const next = periodAfter({ previousEnd: budget.periodEnd, periodStartDay })

  if (today <= next.end) {
    return {
      start: next.start,
      end: next.end,
      ...periodProgress({ today, start: next.start, end: next.end }),
      projected: true,
    }
  }

  const current = periodFor({ today, periodStartDay })

  return {
    start: current.start,
    end: current.end,
    totalDays: current.totalDays,
    daysLeft: current.daysLeft,
    projected: true,
  }
}

/**
 * Batas harian dari anggaran periode berjalan (F02-3, F05-4).
 *
 * - `budget` atau `budget.income` null (F02-4): belum ada F, hasil `null`.
 * - `today` dalam periode `budget`: F = `budget.flexibleFund` (S sudah terkunci
 *   server, K-6).
 * - `today` sesudah `periodEnd` (F02-5, proyeksi offline): periode diturunkan
 *   lewat `resolveBudgetPeriod`; `income` dan `fixedTotal` disalin, S dihitung
 *   ulang dari `primaryGoal` hari ini, lalu F lewat `flexibleFund`.
 *   `projected: true`. `spending` harus untuk periode hasil
 *   `resolveBudgetPeriod`.
 */
export function computeDailyLimitView(input: {
  budget: BudgetDto | null
  primaryGoal: GoalDto | null
  today: LocalDate
  periodStartDay: number
  spending: PeriodSpending
}): DailyLimitView | null {
  const { budget, primaryGoal, today, periodStartDay, spending } = input

  if (budget === null || budget.income === null) return null

  const period = resolveBudgetPeriod({ budget, today, periodStartDay })
  const F = period.projected
    ? flexibleFund({
        income: budget.income,
        fixedTotal: budget.fixedTotal,
        primaryGoal: toPrimaryGoal(toDraft(primaryGoal), today, periodStartDay),
      }).F
    : // `income` terisi berarti server menghitung F (kontrak §3.2).
      (budget.flexibleFund as number)

  const result = dailyLimit({
    F,
    spentBeforeToday: spending.spentBeforeToday,
    spentToday: spending.spentToday,
    daysLeft: period.daysLeft,
    totalDays: period.totalDays,
  })

  return {
    ...result,
    daysLeft: period.daysLeft,
    projected: period.projected,
  }
}

export type OnboardingPreview = {
  /** Dana fleksibel F. Boleh negatif bila target ditolak. */
  F: number
  /** Tabungan bulanan S yang dikunci (0 tanpa target tabungan). */
  S: number
  /** B_h hari ini sebelum ada pengeluaran. */
  limit: number
  /** BR-5: target tabungan butuh lebih dari P − T. */
  rejected: boolean
  /** max(0, P − T). */
  maxRealistic: number
}

/**
 * Pratinjau ringkasan onboarding dan form target (D-03, BR-5): F, S dan
 * B_h = floor(F / N) di periode yang memuat `today`, tanpa pengeluaran.
 */
export function previewOnboarding(input: {
  income: number
  fixedTotal: number
  goal: GoalDraft | null
  today: LocalDate
  periodStartDay: number
}): OnboardingPreview {
  const { income, fixedTotal, goal, today, periodStartDay } = input
  const { S, F, rejected, maxRealistic } = flexibleFund({
    income,
    fixedTotal,
    primaryGoal: toPrimaryGoal(goal, today, periodStartDay),
  })
  const period = periodFor({ today, periodStartDay })
  const { limit } = dailyLimit({
    F,
    spentBeforeToday: 0,
    spentToday: 0,
    daysLeft: period.daysLeft,
    totalDays: period.totalDays,
  })

  return { F, S, limit, rejected, maxRealistic }
}
