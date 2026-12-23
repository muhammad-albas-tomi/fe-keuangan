import { useEffect, useSyncExternalStore } from 'react'
import { useStore } from 'zustand'

import { authStore } from '#/lib/auth/store'

import { getPushState, reconcilePushOwner, subscribePushState } from './push'
import type { PushDeviceState } from './push'

/** Keadaan Web Push perangkat ini untuk akun sesi (lihat `PushDeviceState`). */
export function usePushDeviceState(): PushDeviceState {
  return useSyncExternalStore(subscribePushState, getPushState)
}

/**
 * `true` = push aktif di perangkat ini untuk akun ini (izin diberikan,
 * langganan peramban ada, endpoint sama dengan yang didaftarkan akun ini).
 * `undefined` = belum diketahui.
 */
export function usePushActive(): boolean | undefined {
  const state = usePushDeviceState()

  if (state === 'checking' || state === 'unknown') return undefined

  return state === 'active'
}

/**
 * Dipasang di area terautentikasi: setiap kali sesi siap untuk pengguna
 * (termasuk berganti akun), langganan peramban milik akun lain dicabut.
 * Sesi yang belum siap (`unknown`/`offline`) tidak memicu apa pun.
 */
export function usePushOwnerGuard() {
  const userId = useStore(authStore, (store) =>
    store.status === 'authenticated' ? (store.user?.id ?? null) : null,
  )

  useEffect(() => {
    if (userId !== null) void reconcilePushOwner()
  }, [userId])
}
