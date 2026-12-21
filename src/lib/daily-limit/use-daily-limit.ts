import { useQuery } from '@tanstack/react-query'
import { useEffect, useMemo } from 'react'

import { useOnlineStatus } from '#/hooks/use-online-status'
import { useAuth } from '#/lib/auth/context'
import {
  computeDailyLimitView,
  resolveBudgetPeriod,
} from '#/lib/budgets/daily-limit'
import type { DailyLimitView, PeriodSpending } from '#/lib/budgets/daily-limit'
import { useBudget } from '#/lib/budgets/queries'
import { useCategories } from '#/lib/categories/queries'
import { loadGoals } from '#/lib/goals/api'
import { goalsQueryKey } from '#/lib/goals/queries'
import { findPrimaryGoal } from '#/lib/goals/select'
import { flexibleSpending } from '#/lib/transactions/selectors'
import { useTransactionsView } from '#/lib/transactions/queries'
import type { LocalDate } from '#/shared/budget-engine/budget-engine'
import type { BudgetDto } from '#/types/api/budget'

import { useToday } from './today'

function failed(query: { isError: boolean; data: unknown }) {
  return query.isError && query.data === undefined
}

const NO_SPENDING: PeriodSpending = { spentBeforeToday: 0, spentToday: 0 }

export type DailyLimitState = {
  /** Tanggal lokal pengguna hari ini; berganti pada tengah malam lokal. */
  today: LocalDate
  /** Anggaran periode berjalan; `null` = belum pernah ada (F02-5). */
  budget: BudgetDto | null
  /**
   * B_h hari ini; `null` bila belum ada pemasukan (F02-4) atau data belum
   * siap. Dihitung ulang setiap anggaran, target, atau transaksi (termasuk
   * yang masih di antrean) berubah.
   */
  view: DailyLimitView | null
  /** Pengeluaran fleksibel yang dipakai `view` (U_prev dan s). */
  spending: PeriodSpending
  isPending: boolean
  isError: boolean
  /** Mengulang kueri yang gagal. */
  refetch: () => void
}

/**
 * Batas harian hari ini (F02-3, F05-4): anggaran (FE-5) + target utama
 * (hanya bila periodenya perlu diproyeksikan) + pengeluaran fleksibel dari
 * cermin dan overlay outbox (FE-2), memakai zona waktu dan tanggal mulai
 * periode dari sesi. Semua sumber dibaca dari penyimpanan perangkat bila
 * offline, jadi angka tetap muncul dan berubah seketika setelah mencatat.
 */
export function useDailyLimit(): DailyLimitState {
  const online = useOnlineStatus()
  const timeZone = useAuth(
    (store) =>
      store.user?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
  )
  const periodStartDay = useAuth((store) => store.user?.periodStartDay ?? 1)
  const today = useToday(timeZone)

  const budgetQuery = useBudget()
  const categoriesQuery = useCategories()
  const transactionsQuery = useTransactionsView()
  const budget = budgetQuery.data?.budget
  const period = useMemo(
    () =>
      budget
        ? resolveBudgetPeriod({ budget, today, periodStartDay })
        : undefined,
    [budget, today, periodStartDay],
  )
  const projected = period?.projected === true
  // Target utama hanya dipakai untuk proyeksi periode baru (S dihitung ulang,
  // K-6); dalam periode berjalan S sudah terkunci di anggaran. Tetap diambil
  // saat online agar cache perangkat terisi untuk proyeksi saat offline.
  const goalsQuery = useQuery({
    queryKey: goalsQueryKey,
    queryFn: loadGoals,
    networkMode: 'always',
    retry: false,
  })
  const goals = goalsQuery.data?.goals
  const { refetch: refetchBudget } = budgetQuery

  // Periode berakhir sementara data anggaran masih yang lama (aplikasi dibuka
  // melewati pergantian periode): tanyakan server, yang membuat periode baru.
  useEffect(() => {
    if (projected && online) void refetchBudget()
  }, [projected, online, today, refetchBudget])

  const categories = categoriesQuery.data?.categories
  const rows = transactionsQuery.data
  const spending = useMemo(
    () =>
      period && categories && rows
        ? flexibleSpending(rows, categories, {
            periodStart: period.start,
            today,
          })
        : NO_SPENDING,
    [period, categories, rows, today],
  )
  const view = useMemo(() => {
    if (!budget || (projected && goalsQuery.isPending)) return null

    // Proyeksi offline tanpa target di cache (galat) dihitung tanpa target:
    // angkanya tetap berlabel perkiraan.
    return computeDailyLimitView({
      budget,
      primaryGoal: goals ? findPrimaryGoal(goals) : null,
      today,
      periodStartDay,
      spending,
    })
  }, [
    budget,
    projected,
    goals,
    goalsQuery.isPending,
    today,
    periodStartDay,
    spending,
  ])

  const queries = [budgetQuery, categoriesQuery, transactionsQuery]

  return {
    today,
    budget: budget ?? null,
    view,
    spending,
    isPending:
      queries.some((query) => query.isPending) ||
      (projected && goalsQuery.isPending),
    // Gagal ambil ulang dengan data lama masih ada bukan galat tampilan.
    isError: queries.some(failed),
    refetch: () => {
      for (const query of queries) if (failed(query)) void query.refetch()
    },
  }
}
