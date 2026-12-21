import { useEffect, useState } from 'react'

import { subscribeDataChanged } from '#/lib/db/changes'
import { SYNC_INITIAL_PULLED_KEY } from '#/lib/db/schema'
import { kvGet } from '#/lib/db/stores'

/**
 * `false` selama riwayat transaksi di perangkat ini belum ditarik penuh dari
 * server (perangkat baru, tarikan pertama belum selesai): saldo dan pengeluaran
 * yang dihitung dari penyimpanan lokal belum lengkap. Awalnya `true` agar
 * Beranda tidak berkedip; gagal membaca kv dianggap lengkap.
 */
export function useHistoryReady(): boolean {
  const [ready, setReady] = useState(true)

  useEffect(() => {
    let active = true

    function read() {
      kvGet<boolean>(SYNC_INITIAL_PULLED_KEY)
        .then((pulled) => {
          if (active) setReady(pulled === true)
        })
        .catch(() => undefined)
    }

    read()

    const unsubscribe = subscribeDataChanged((store) => {
      if (store === 'kv') read()
    })

    return () => {
      active = false
      unsubscribe()
    }
  }, [])

  return ready
}
