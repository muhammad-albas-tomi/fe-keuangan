import { useEffect, useState } from 'react'

import { notifyDataChanged, subscribeDataChanged } from '#/lib/db/changes'
import { countPending, listNeedsAttention } from '#/lib/db/outbox'
import { kvGet, kvSet } from '#/lib/db/stores'

/** kv: ISO waktu putaran sinkron (push + pull) terakhir yang berhasil. */
export const SYNC_LAST_SYNCED_KEY = 'sync.transactions.lastSyncedAt'

export type SyncStatus = {
  /** Operasi yang belum dikonfirmasi server (`pending` + `sending`). */
  pending: number
  /** Operasi `conflict`/`rejected` yang belum ditutup pengguna. */
  needsAttention: number
  /** ISO, `null` bila belum pernah berhasil di perangkat ini. */
  lastSyncedAt: string | null
}

const EMPTY: SyncStatus = {
  pending: 0,
  needsAttention: 0,
  lastSyncedAt: null,
}

export async function markSynced(now: Date = new Date()) {
  await kvSet(SYNC_LAST_SYNCED_KEY, now.toISOString())
  notifyDataChanged('kv')
}

export async function readSyncStatus(): Promise<SyncStatus> {
  const [pending, attention, lastSyncedAt] = await Promise.all([
    countPending(),
    listNeedsAttention(),
    kvGet<string>(SYNC_LAST_SYNCED_KEY),
  ])

  return {
    pending,
    needsAttention: attention.length,
    lastSyncedAt: lastSyncedAt ?? null,
  }
}

/**
 * Status sinkron untuk penanda "belum tersinkron". Diperbarui setiap
 * `outbox`/`kv` berubah, di tab ini maupun tab lain. Gagal membaca
 * penyimpanan lokal tidak mengganggu layar: nilai terakhir dipertahankan.
 */
export function useSyncStatus(): SyncStatus {
  const [status, setStatus] = useState<SyncStatus>(EMPTY)

  useEffect(() => {
    let active = true
    // Hasil bacaan lama tidak boleh menimpa yang lebih baru.
    let latest = 0

    function refresh() {
      const ticket = ++latest

      readSyncStatus()
        .then((next) => {
          if (active && ticket === latest) setStatus(next)
        })
        .catch(() => undefined)
    }

    refresh()

    const unsubscribe = subscribeDataChanged((store) => {
      if (store === 'outbox' || store === 'kv') refresh()
    })

    return () => {
      active = false
      unsubscribe()
    }
  }, [])

  return status
}
