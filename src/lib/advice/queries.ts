import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { onlineOnly } from '#/lib/notifications/online-only'
import type { AdviceDto, AdviceFeedback } from '#/types/api/advice'

import { fetchAdvice, sendAdviceFeedback } from './api'

export const adviceQueryKey: string[] = ['advice']

type FeedbackVariables = { id: string; feedback: AdviceFeedback }

/**
 * Saran hari ini untuk Beranda. Online saja: tanpa cache IndexedDB, kueri
 * ditahan TanStack Query selama offline.
 */
export function useAdvice() {
  return useQuery({
    queryKey: adviceQueryKey,
    queryFn: fetchAdvice,
    retry: false,
  })
}

/** Umpan balik saran; butir hasil server menggantikan butir itu di cache. */
export function useAdviceFeedback() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: onlineOnly(({ id, feedback }: FeedbackVariables) =>
      sendAdviceFeedback(id, { feedback }),
    ),
    networkMode: 'always',
    onSuccess: (advice: AdviceDto) => {
      queryClient.setQueryData<AdviceDto[]>(adviceQueryKey, (list) =>
        list?.map((item) => (item.id === advice.id ? advice : item)),
      )
    },
  })
}
