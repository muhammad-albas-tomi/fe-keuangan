import { useStore } from 'zustand'
import { createStore } from 'zustand/vanilla'
import type { StoreApi } from 'zustand/vanilla'

/**
 * Keadaan gerbang kunci (D-19). Hanya di memori dan sengaja tidak dipersist:
 * dokumen yang baru dibuka (cold start, reload) selalu mulai terkunci.
 *
 * - `locked`: layar kunci menutupi aplikasi. Awalnya `true`; menjadi `false`
 *   karena PIN benar, masuk dengan sandi, atau perangkat belum punya PIN.
 * - `pinConfigured`: ada PIN di perangkat? `null` sebelum pernah dibaca.
 *   Gerbang hanya menutup bila nilainya bukan `false`.
 */
export type LockState = {
  locked: boolean
  pinConfigured: boolean | null
}

export type LockActions = {
  lock: () => void
  unlock: () => void
  setPinConfigured: (configured: boolean) => void
}

export type LockStore = LockState & LockActions

export type LockStoreApi = StoreApi<LockStore>

export const defaultLockState: LockState = {
  locked: true,
  pinConfigured: null,
}

export const createLockStore = (
  initState: LockState = defaultLockState,
): LockStoreApi =>
  createStore<LockStore>()((set) => ({
    ...initState,
    lock: () => set({ locked: true }),
    unlock: () => set({ locked: false }),
    setPinConfigured: (pinConfigured) => set({ pinConfigured }),
  }))

export const lockStore = createLockStore()

/** Layar kunci harus menutup aplikasi (PIN ada atau belum diketahui). */
export const selectCovered = (state: LockStore) =>
  state.locked && state.pinConfigured !== false

export function useLockStore<T>(selector: (state: LockStore) => T): T {
  return useStore(lockStore, selector)
}
