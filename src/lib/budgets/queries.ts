import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'

import { useOnlineStatus } from '#/hooks/use-online-status'
import type {
  AllocationMoveInput,
  BudgetDto,
  BudgetUpdateInput,
} from '#/types/api/budget'

import {
  cacheBudget,
  loadBudget,
  moveAllocation,
  saveBudget,
  setAllocation,
} from './api'
import type { BudgetSnapshot } from './api'

export const budgetQueryKey: string[] = ['budgets', 'current']

type SetAllocationVariables = { categoryId: string; amount: number | null }

/**
 * Anggaran periode berjalan. `networkMode: 'always'` agar fungsi query tetap
 * jalan saat peramban offline dan jatuh ke cache IndexedDB. `readOnly` benar
 * bila offline atau data berasal dari cache: mutasi harus dinonaktifkan.
 */
export function useBudget() {
  const online = useOnlineStatus()
  const query = useQuery({
    queryKey: budgetQueryKey,
    queryFn: loadBudget,
    networkMode: 'always',
    retry: false,
  })
  const { refetch } = query
  const source = query.data?.source

  // Koneksi kembali sementara yang tampil masih cache: ambil data terbaru.
  useEffect(() => {
    if (online && source === 'cache') void refetch()
  }, [online, source, refetch])

  return { ...query, readOnly: !online || source === 'cache' }
}

function useBudgetMutation<TVariables>(
  mutationFn: (variables: TVariables) => Promise<BudgetDto>,
) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn,
    networkMode: 'always',
    // Setiap endpoint anggaran mengembalikan `BudgetDto` penuh: cache kv dan
    // cache query diganti dari respons, tanpa GET ulang.
    onSuccess: async (budget) => {
      await cacheBudget(budget)
      queryClient.setQueryData<BudgetSnapshot>(budgetQueryKey, {
        budget,
        source: 'server',
      })
    },
  })
}

/** Ubah penghasilan dan/atau butir tetap (`fixedItems` mengganti semua). */
export function useSaveBudget() {
  return useBudgetMutation((input: BudgetUpdateInput) => saveBudget(input))
}

/** Tulis atau hapus (`amount: null`) jatah satu kategori fleksibel. */
export function useSetAllocation() {
  return useBudgetMutation(({ categoryId, amount }: SetAllocationVariables) =>
    setAllocation(categoryId, { amount }),
  )
}

/** Pindahkan jatah antar-kategori dalam satu transaksi server (D-11). */
export function useMoveAllocation() {
  return useBudgetMutation((input: AllocationMoveInput) =>
    moveAllocation(input),
  )
}
