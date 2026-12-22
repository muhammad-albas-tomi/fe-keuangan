import { useMemo } from 'react'

import { useAuth } from '#/lib/auth/context'
import { resolveTimeZone, useToday } from '#/lib/daily-limit/today'
import { useCategories } from '#/lib/categories/queries'
import { useTransactionsView } from '#/lib/transactions/queries'
import type { TransactionRow } from '#/lib/transactions/view'
import type { LocalDate } from '#/shared/budget-engine/budget-engine'
import type { AllocationDto } from '#/types/api/budget'
import type { CategoryDto } from '#/types/api/category'

import { resolveBudgetPeriod } from './daily-limit'
import { useBudget } from './queries'

/** Pemakaian satu amplop (kategori fleksibel ber-jatah) di periode berjalan. */
export type EnvelopeUsage = {
  categoryId: string
  /** Jatah periode ini. */
  allocated: number
  /** Pengeluaran fleksibel kategori ini dari awal periode sampai hari ini. */
  used: number
  /** `allocated − used`; negatif = lebihnya. */
  remaining: number
  /** `floor(used × 100 / allocated)`, boleh > 100; 0 bila jatah 0. */
  percent: number
  /** Jatah habis (F06-4, A-S3-7): `allocated > 0 && used ≥ allocated`. */
  exhausted: boolean
}

/** Jatah default kategori (D-11): isi periode baru yang dibuat server dari `monthlyLimit` (§3.5). */
export function defaultAllocations(
  categories: readonly CategoryDto[],
): AllocationDto[] {
  return categories.flatMap((category) =>
    category.kind === 'flexible' &&
    category.archivedAt === null &&
    category.monthlyLimit !== null
      ? [{ categoryId: category.id, amount: category.monthlyLimit }]
      : [],
  )
}

/**
 * Terpakai per amplop (F06-4). Hanya kategori fleksibel (`kind` sekarang,
 * A-17; termasuk yang diarsipkan) yang punya jatah; urutan mengikuti
 * `allocations`. Terpakai = pengeluaran manual dan berulang (bukan
 * penyesuaian) dengan `occurredOn ∈ [period.start, period.today]`, termasuk
 * baris yang masih di antrean — sama dengan U di `flexibleSpending`.
 */
export function envelopeUsage(input: {
  allocations: ReadonlyArray<{ categoryId: string; amount: number | null }>
  categories: readonly CategoryDto[]
  rows: readonly TransactionRow[]
  period: { start: LocalDate; today: LocalDate }
}): EnvelopeUsage[] {
  const { allocations, categories, rows, period } = input
  const flexible = new Set(
    categories
      .filter((category) => category.kind === 'flexible')
      .map((category) => category.id),
  )
  const used = new Map<string, number>()

  for (const { categoryId, amount } of allocations) {
    if (amount !== null && flexible.has(categoryId)) used.set(categoryId, 0)
  }

  for (const row of rows) {
    const { categoryId } = row
    const spent = categoryId === null ? undefined : used.get(categoryId)

    // Baris yang dihitung sama dengan `flexibleSpending`: belum dihapus dan
    // ada di server atau masih di antrean (`rejected` yang tidak pernah
    // sampai ke server tidak dihitung).
    if (
      categoryId === null ||
      spent === undefined ||
      row.deletedAt !== null ||
      !(row.onServer || row.syncState === 'pending') ||
      row.type !== 'expense' ||
      row.source === 'adjustment' ||
      row.occurredOn < period.start ||
      row.occurredOn > period.today
    ) {
      continue
    }

    used.set(categoryId, spent + row.amount)
  }

  return allocations.flatMap(({ categoryId, amount }) => {
    const spent = used.get(categoryId)

    if (amount === null || spent === undefined) return []

    return [
      {
        categoryId,
        allocated: amount,
        used: spent,
        remaining: amount - spent,
        percent: amount > 0 ? Math.floor((spent * 100) / amount) : 0,
        exhausted: amount > 0 && spent >= amount,
      },
    ]
  })
}

export type EnvelopeUsageState = {
  /** Pemakaian per amplop; kosong selama data belum siap atau tanpa anggaran. */
  usage: readonly EnvelopeUsage[]
  /** Kategori yang jatahnya habis, untuk penanda di pemilih kategori. */
  exhaustedCategoryIds: ReadonlySet<string>
  isPending: boolean
}

const NO_USAGE: readonly EnvelopeUsage[] = []

/**
 * Pemakaian amplop hari ini dari data perangkat (anggaran, kategori, cermin
 * transaksi + antrean), jadi tetap ada saat offline dan ikut berubah setelah
 * mencatat. Periode dan tanggal sama dengan `useDailyLimit`; periode yang
 * diproyeksikan (belum ada di server) memakai jatah default kategori, seperti
 * layar Anggaran.
 */
export function useEnvelopeUsage(): EnvelopeUsageState {
  const timeZone = useAuth((store) => resolveTimeZone(store.user?.timezone))
  const periodStartDay = useAuth((store) => store.user?.periodStartDay ?? 1)
  const today = useToday(timeZone)

  const budgetQuery = useBudget()
  const categoriesQuery = useCategories()
  const transactionsQuery = useTransactionsView()
  const budget = budgetQuery.data?.budget
  const categories = categoriesQuery.data?.categories
  const rows = transactionsQuery.data

  const usage = useMemo(() => {
    if (!budget || !categories || !rows) return NO_USAGE

    const period = resolveBudgetPeriod({ budget, today, periodStartDay })

    return envelopeUsage({
      allocations: period.projected
        ? defaultAllocations(categories)
        : budget.allocations,
      categories,
      rows,
      period: { start: period.start, today },
    })
  }, [budget, categories, rows, today, periodStartDay])
  const exhaustedCategoryIds = useMemo(
    () =>
      new Set(
        usage.flatMap((item) => (item.exhausted ? [item.categoryId] : [])),
      ),
    [usage],
  )

  return {
    usage,
    exhaustedCategoryIds,
    isPending:
      budgetQuery.isPending ||
      categoriesQuery.isPending ||
      transactionsQuery.isPending,
  }
}
