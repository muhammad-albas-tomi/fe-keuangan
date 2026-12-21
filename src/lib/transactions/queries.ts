import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'

import { subscribeDataChanged } from '#/lib/db/changes'

import { listTransactionsView } from './view'
import type { TransactionFilter } from './view'

// Bukan `as const`: tipe `Register` query key di `#/lib/query/type` menolak tuple readonly.
export const transactionsViewQueryKey: string[] = ['transactions-view']

/**
 * Daftar transaksi (cermin + overlay outbox) dari IndexedDB. Dibaca ulang
 * setiap `transactions`/`outbox` berubah, di tab ini maupun tab lain. Tidak
 * butuh jaringan, jadi `networkMode: 'always'`.
 */
export function useTransactionsView(filter: TransactionFilter = {}) {
  const queryClient = useQueryClient()
  const query = useQuery({
    queryKey: [...transactionsViewQueryKey, filter],
    queryFn: () => listTransactionsView(filter),
    networkMode: 'always',
    retry: false,
  })

  useEffect(
    () =>
      subscribeDataChanged((store) => {
        if (store === 'transactions' || store === 'outbox') {
          void queryClient.invalidateQueries({
            queryKey: transactionsViewQueryKey,
          })
        }
      }),
    [queryClient],
  )

  return query
}
