import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { onlineOnly } from '#/lib/query/online-only'
import type { AdviceDto, AdviceFeedback } from '#/types/api/advice'
import type { LocalDate } from '#/types/api/transaction'

import { fetchAdvice, sendAdviceFeedback } from './api'
import { selectTodayAdvice } from './select'

export const adviceQueryKey: string[] = ['advice']

type FeedbackVariables = { id: string; feedback: AdviceFeedback }

/**
 * Saran hari ini untuk Beranda, sudah disaring `selectTodayAdvice`. Online
 * saja (tanpa cache IndexedDB): `enabled` dikendalikan pemanggil, dan selama
 * offline hanya data yang sudah ada di memori yang tampil. Kunci memuat
 * `today`, jadi lewat tengah malam lokal kueri berganti dan diambil ulang.
 * Worker menulis saran tiap 5 menit, jadi `staleTime` global (5 menit) tidak
 * dipakai: diambil ulang setiap Beranda dibuka dan saat aplikasi kembali
 * difokuskan.
 */
export function useAdvice({
  today,
  enabled,
}: {
  today: LocalDate
  enabled: boolean
}) {
  return useQuery({
    queryKey: [...adviceQueryKey, today],
    queryFn: fetchAdvice,
    enabled,
    retry: false,
    staleTime: 0,
    refetchOnMount: true,
    refetchOnWindowFocus: true,
    select: (advice: AdviceDto[]) => selectTodayAdvice(advice, today),
  })
}

/**
 * Umpan balik saran; butir hasil server menggantikan butir itu di cache (semua
 * tanggal). Tanpa pembaruan optimis: pilihan baru tampil setelah tersimpan.
 */
export function useAdviceFeedback() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: onlineOnly(({ id, feedback }: FeedbackVariables) =>
      sendAdviceFeedback(id, { feedback }),
    ),
    networkMode: 'always',
    onSuccess: (advice: AdviceDto) => {
      queryClient.setQueriesData<AdviceDto[]>(
        { queryKey: adviceQueryKey },
        (list) => list?.map((item) => (item.id === advice.id ? advice : item)),
      )
    },
  })
}
