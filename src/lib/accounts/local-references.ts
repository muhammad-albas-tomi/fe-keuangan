import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'

import { subscribeDataChanged } from '#/lib/db/changes'
import { listNeedsAttention, listOpen } from '#/lib/db/outbox'

/**
 * Id akun yang masih dirujuk operasi outbox perangkat ini (menunggu dikirim,
 * atau `conflict`/`rejected` yang belum ditutup). Akun seperti itu belum aman
 * dihapus: transaksinya belum atau akan sampai ke server.
 */
export async function listLocallyReferencedAccountIds() {
  const [open, attention] = await Promise.all([
    listOpen(),
    listNeedsAttention(),
  ])
  const ids = new Set<string>()

  for (const operation of [...open, ...attention]) {
    if (!operation.data) continue

    ids.add(operation.data.accountId)

    if (operation.data.toAccountId !== null) {
      ids.add(operation.data.toAccountId)
    }
  }

  return ids
}

export const localAccountReferencesQueryKey: Array<string> = [
  'account-local-references',
]

/** Himpunan id akun yang dirujuk operasi lokal; `undefined` selama dibaca. */
export function useLocallyReferencedAccountIds() {
  const client = useQueryClient()
  const query = useQuery({
    queryKey: localAccountReferencesQueryKey,
    queryFn: listLocallyReferencedAccountIds,
    networkMode: 'always',
    retry: false,
    // Isi berubah hanya lewat outbox; selalu baca ulang saat layar dibuka.
    gcTime: 0,
  })

  useEffect(
    () =>
      subscribeDataChanged((store) => {
        if (store === 'outbox') {
          void client.invalidateQueries({
            queryKey: localAccountReferencesQueryKey,
          })
        }
      }),
    [client],
  )

  return query.data
}
