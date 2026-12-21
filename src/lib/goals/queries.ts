import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'

import { useOnlineStatus } from '#/hooks/use-online-status'
import { budgetQueryKey } from '#/lib/budgets/queries'
import { put, remove } from '#/lib/db/stores'
import type {
  GoalCreateInput,
  GoalDto,
  GoalUpdateInput,
} from '#/types/api/goal'

import { createGoal, deleteGoal, loadGoals, updateGoal } from './api'
import type { GoalsSnapshot } from './api'
import { upsertGoal } from './select'

export const goalsQueryKey: string[] = ['goals']

type SaveVariables =
  | { id?: undefined; input: GoalCreateInput }
  | { id: string; input: GoalUpdateInput }
type ArchiveVariables = { id: string; archived: boolean }

/**
 * Daftar target (aktif dan diarsipkan). Pola sama dengan `useCategories`:
 * jatuh ke cache IndexedDB saat offline dan `readOnly` bila offline atau data
 * berasal dari cache.
 */
export function useGoals() {
  const online = useOnlineStatus()
  const query = useQuery({
    queryKey: goalsQueryKey,
    queryFn: loadGoals,
    networkMode: 'always',
    retry: false,
  })
  const { refetch } = query
  const source = query.data?.source

  useEffect(() => {
    if (online && source === 'cache') void refetch()
  }, [online, source, refetch])

  return { ...query, readOnly: !online || source === 'cache' }
}

/**
 * Menulis hasil mutasi ke cache IndexedDB dan cache query. Mengubah satu target
 * bisa mengubah target lain (yang utama diturunkan, yang tertua dinaikkan saat
 * utama diarsipkan atau dihapus) dan S/F anggaran (K-6), jadi setelahnya daftar
 * target dan anggaran diambil ulang.
 */
function useGoalCache() {
  const queryClient = useQueryClient()

  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: goalsQueryKey }),
      queryClient.invalidateQueries({ queryKey: budgetQueryKey }),
    ])
  }

  return {
    async store(goal: GoalDto) {
      await put('goals', goal)
      queryClient.setQueryData<GoalsSnapshot>(
        goalsQueryKey,
        (snapshot) =>
          snapshot && { ...snapshot, goals: upsertGoal(snapshot.goals, goal) },
      )
      await refresh()
    },
    async drop(id: string) {
      await remove('goals', id)
      queryClient.setQueryData<GoalsSnapshot>(
        goalsQueryKey,
        (snapshot) =>
          snapshot && {
            ...snapshot,
            goals: snapshot.goals.filter((goal) => goal.id !== id),
          },
      )
      await refresh()
    },
  }
}

/** Buat (tanpa `id`) atau ubah (dengan `id`) target. */
export function useSaveGoal() {
  const cache = useGoalCache()

  return useMutation({
    mutationFn: (variables: SaveVariables) =>
      variables.id === undefined
        ? createGoal(variables.input)
        : updateGoal(variables.id, variables.input),
    networkMode: 'always',
    onSuccess: cache.store,
  })
}

export function useArchiveGoal() {
  const cache = useGoalCache()

  return useMutation({
    mutationFn: ({ id, archived }: ArchiveVariables) =>
      updateGoal(id, { archived }),
    networkMode: 'always',
    onSuccess: cache.store,
  })
}

export function useDeleteGoal() {
  const cache = useGoalCache()

  return useMutation({
    mutationFn: deleteGoal,
    networkMode: 'always',
    onSuccess: (_data, id) => cache.drop(id),
  })
}
