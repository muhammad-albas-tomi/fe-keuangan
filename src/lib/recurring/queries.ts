import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AxiosError } from 'axios'
import { useEffect } from 'react'

import { useOnlineStatus } from '#/hooks/use-online-status'
import { ApiError } from '#/lib/errors/api-error'
import type {
  RecurringListParams,
  RecurringRuleDto,
  RecurringRuleInput,
  RecurringRuleUpdateInput,
  RecurringUpcomingParams,
} from '#/types/api/recurring'

import {
  cacheRecurringRule,
  createRecurringRule,
  deleteRecurringRule,
  fetchUpcomingRecurring,
  loadRecurringRules,
  resolveRecurringListParams,
  uncacheRecurringRule,
  updateRecurringRule,
} from './api'

/** Awalan semua kueri berulang (daftar dan upcoming): target invalidasi. */
export const recurringQueryKey: string[] = ['recurring']

export function recurringRulesQueryKey(params: RecurringListParams = {}) {
  return [...recurringQueryKey, 'list', resolveRecurringListParams(params)]
}

export function upcomingRecurringQueryKey(
  params: RecurringUpcomingParams = {},
) {
  return [...recurringQueryKey, 'upcoming', params]
}

type SaveVariables =
  | { id?: undefined; input: RecurringRuleInput }
  | { id: string; input: RecurringRuleUpdateInput }
type PauseVariables = { id: string; paused: boolean }

/**
 * Daftar aturan berulang. Pola `useBudget`: `networkMode: 'always'` agar
 * fungsi query tetap jalan offline dan membaca cache kv; `readOnly` benar bila
 * offline atau data dari cache, dan mutasi harus dinonaktifkan (A-14, A-S3-4).
 */
export function useRecurringRules(params: RecurringListParams = {}) {
  const online = useOnlineStatus()
  const query = useQuery({
    queryKey: recurringRulesQueryKey(params),
    queryFn: () => loadRecurringRules(params),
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

/**
 * Kemunculan berikutnya per aturan aktif dalam `days` hari (bawaan server 7).
 * Tanpa cache offline: kueri ditahan TanStack Query selama offline.
 */
export function useUpcomingRecurring(params: RecurringUpcomingParams = {}) {
  return useQuery({
    queryKey: upcomingRecurringQueryKey(params),
    queryFn: () => fetchUpcomingRecurring(params),
    retry: false,
  })
}

/**
 * Mutasi aturan hanya online (A-S3-4): saat peramban offline ditolak sebagai
 * error jaringan tanpa request, sehingga `mapRecurringError` memberi pesan
 * koneksi yang sama dengan kegagalan jaringan sungguhan.
 */
function onlineOnly<TVariables, TData>(
  mutationFn: (variables: TVariables) => Promise<TData>,
) {
  return (variables: TVariables) => {
    if (!navigator.onLine) {
      return Promise.reject(
        ApiError.fromAxiosError(
          new AxiosError('Network Error', AxiosError.ERR_NETWORK),
        ),
      )
    }

    return mutationFn(variables)
  }
}

/**
 * Menulis hasil mutasi ke cache kv lalu mengambil ulang semua kueri berulang:
 * daftar (status/urutan bisa berubah) dan upcoming (jadwal berubah).
 */
function useRecurringCache() {
  const queryClient = useQueryClient()
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: recurringQueryKey })

  return {
    async store(rule: RecurringRuleDto) {
      await cacheRecurringRule(rule)
      await refresh()
    },
    async drop(id: string) {
      await uncacheRecurringRule(id)
      await refresh()
    },
  }
}

/** Buat (tanpa `id`) atau ubah (dengan `id`) aturan. `type` tidak bisa diubah. */
export function useSaveRecurring() {
  const cache = useRecurringCache()

  return useMutation({
    mutationFn: onlineOnly((variables: SaveVariables) =>
      variables.id === undefined
        ? createRecurringRule(variables.input)
        : updateRecurringRule(variables.id, variables.input),
    ),
    networkMode: 'always',
    onSuccess: cache.store,
  })
}

/** Jeda (`paused: true`) atau lanjutkan tanpa membuat kemunculan terlewat. */
export function usePauseRecurring() {
  const cache = useRecurringCache()

  return useMutation({
    mutationFn: onlineOnly(({ id, paused }: PauseVariables) =>
      updateRecurringRule(id, { paused }),
    ),
    networkMode: 'always',
    onSuccess: cache.store,
  })
}

/** Hapus aturan; transaksi yang sudah dibuat worker tetap ada. */
export function useDeleteRecurring() {
  const cache = useRecurringCache()

  return useMutation({
    mutationFn: onlineOnly((id: string) => deleteRecurringRule(id)),
    networkMode: 'always',
    onSuccess: (_data, id: string) => cache.drop(id),
  })
}
