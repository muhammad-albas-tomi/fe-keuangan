import { useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'

import { subscribeDataChanged } from '#/lib/db/changes'
import { kvGet } from '#/lib/db/stores'
import { SYNC_LAST_SYNCED_KEY } from '#/lib/sync/status'

import { reportsQueryKey } from './queries'

/**
 * Laporan dan CSV dihitung server dari transaksi yang sudah tersinkron. Setiap
 * putaran sinkron selesai (`lastSyncedAt` berubah, di tab ini maupun tab
 * lain), semua kueri laporan diambil ulang agar catatan yang baru sampai di
 * server ikut terhitung.
 */
export function useRefetchReportsAfterSync() {
  const client = useQueryClient()

  useEffect(() => {
    let active = true
    // Dibaca berantai: perbandingan selalu dengan nilai yang terakhir dilihat.
    let last = kvGet<string>(SYNC_LAST_SYNCED_KEY).catch(() => undefined)

    const unsubscribe = subscribeDataChanged((store) => {
      if (store !== 'kv') return

      last = last.then(async (previous) => {
        const current =
          (await kvGet<string>(SYNC_LAST_SYNCED_KEY).catch(() => undefined)) ??
          previous

        if (active && current !== previous) {
          void client.invalidateQueries({ queryKey: reportsQueryKey })
        }

        return current
      })
    })

    return () => {
      active = false
      unsubscribe()
    }
  }, [client])
}
