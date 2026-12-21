import type { PropsWithChildren } from 'react'

import { IDLE_LOCK_MS } from '#/lib/lock/gate'
import { useSessionRecovery } from '#/lib/lock/recovery'
import { selectCovered, useLockStore } from '#/lib/lock/store'
import { useBackgroundLock, useIdleLock } from '#/lib/lock/triggers'

import { LockScreen } from './lock-screen'

/**
 * Gerbang UI aplikasi terproteksi. Saat terkunci hanya `LockScreen` yang
 * dirender: isi aplikasi (`children`) dilepas dari DOM, sehingga data
 * sensitif tidak terlihat atau terbaca, dan tidak ada halaman di bawahnya
 * yang menerima input. Pemicu kunci (idle, background) dan pemulihan sesi
 * offline tetap berjalan.
 */
export function LockGate({ children }: PropsWithChildren) {
  const covered = useLockStore(selectCovered)

  useIdleLock(IDLE_LOCK_MS)
  useBackgroundLock()
  useSessionRecovery()

  return covered ? <LockScreen /> : children
}
