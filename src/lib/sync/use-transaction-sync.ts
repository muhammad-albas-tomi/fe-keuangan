import { useEffect } from 'react'

import { authStore } from '#/lib/auth/store'
import { setSyncTrigger } from '#/lib/transactions/sync-trigger'

import { createTransactionSyncRunner } from './transactions-sync'

/**
 * Menjalankan sinkron transaksi selama layout terproteksi terpasang (D-17).
 *
 * - Pemicu bawaan runner: saat dipasang, `online`, dan tab kembali terlihat.
 * - Status sesi menjadi `authenticated` (F3): login, atau pulih dari buka
 *   offline. Sebelum itu runner menolak jalan (D-18), jadi pemicu `online`
 *   yang datang lebih dulu dari refresh sesi tidak terbuang percuma.
 * - Tulis lokal (`setSyncTrigger`, dipakai `lib/transactions`).
 */
export function useTransactionSync() {
  useEffect(() => {
    const runner = createTransactionSyncRunner()
    const unsubscribe = authStore.subscribe((state, previous) => {
      if (
        state.status === 'authenticated' &&
        previous.status !== 'authenticated'
      ) {
        void runner.run()
      }
    })

    setSyncTrigger(() => void runner.run())
    runner.start()

    return () => {
      unsubscribe()
      setSyncTrigger(null)
      runner.stop()
    }
  }, [])
}
