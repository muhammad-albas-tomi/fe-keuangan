import {
  computeDailyLimitView,
  resolveBudgetPeriod,
} from '#/lib/budgets/daily-limit'
import type { BudgetPeriod, DailyLimitView } from '#/lib/budgets/daily-limit'
import { flexibleSpending } from '#/lib/transactions/selectors'
import type { TransactionRow } from '#/lib/transactions/view'
import { periodFor, savingsNeed } from '#/shared/budget-engine/budget-engine'
import type { LocalDate } from '#/shared/budget-engine/budget-engine'
import type { BudgetDto } from '#/types/api/budget'
import type { CategoryDto } from '#/types/api/category'
import type { GoalDto } from '#/types/api/goal'

export type BudgetView = {
  /** Periode yang ditampilkan: periode `budget`, atau proyeksinya bila sudah lewat. */
  period: BudgetPeriod
  /** Periode lebih pendek/panjang dari biasa karena tanggal mulai periode diganti (A-6). */
  transition: boolean
  /** F periode yang ditampilkan; `null` bila pemasukan belum diisi. */
  fund: number | null
  /** S periode yang ditampilkan. */
  savings: number
  /** B_h; `null` bila F tidak ada atau pengeluaran belum bisa dibaca. */
  daily: DailyLimitView | null
}

const NO_SPENDING = { spentBeforeToday: 0, spentToday: 0 }

/** S periode proyeksi: kebutuhan tabungan target utama hari ini (D-04), 0 selain tabungan. */
function projectedSavings(
  goal: GoalDto | null,
  today: LocalDate,
  periodStartDay: number,
) {
  if (goal === null || goal.type !== 'savings' || goal.deadline === null) {
    return 0
  }

  return savingsNeed({
    targetAmount: goal.targetAmount,
    savedAmount: goal.savedAmount,
    deadline: goal.deadline,
    today,
    periodStartDay,
  }).amount
}

/**
 * Menurunkan tampilan anggaran dari data lokal. `categories` dan `rows`
 * `undefined` berarti belum terbaca: B_h `null`, F tetap tersedia.
 */
export function buildBudgetView(input: {
  budget: BudgetDto
  primaryGoal: GoalDto | null
  categories: readonly CategoryDto[] | undefined
  rows: readonly TransactionRow[] | undefined
  today: LocalDate
  periodStartDay: number
}): BudgetView {
  const { budget, primaryGoal, categories, rows, today, periodStartDay } = input
  const period = resolveBudgetPeriod({ budget, today, periodStartDay })
  const natural = periodFor({ today: period.start, periodStartDay })
  const common = { budget, primaryGoal, today, periodStartDay }
  // Tanpa pengeluaran, `remainingPeriod` = F persis: satu jalur untuk periode
  // berjalan (F server) dan proyeksi (F dihitung ulang).
  const withoutSpending = computeDailyLimitView({
    ...common,
    spending: NO_SPENDING,
  })
  const spending =
    categories && rows
      ? flexibleSpending(rows, categories, { periodStart: period.start, today })
      : null

  return {
    period,
    transition: natural.start !== period.start || natural.end !== period.end,
    fund: withoutSpending?.remainingPeriod ?? null,
    savings: period.projected
      ? projectedSavings(primaryGoal, today, periodStartDay)
      : budget.savingsTarget,
    daily: spending ? computeDailyLimitView({ ...common, spending }) : null,
  }
}

const dayFormatter = new Intl.DateTimeFormat('id-ID', {
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
})
const yearFormatter = new Intl.DateTimeFormat('id-ID', {
  year: 'numeric',
  timeZone: 'UTC',
})

function toUtc(date: LocalDate) {
  return new Date(`${date}T00:00:00Z`)
}

/** `2026-12-21`, `2027-01-20` → `"21 Des – 20 Jan 2027"`. */
export function formatPeriod(start: LocalDate, end: LocalDate) {
  return `${dayFormatter.format(toUtc(start))} – ${dayFormatter.format(toUtc(end))} ${yearFormatter.format(toUtc(end))}`
}
