import { createStore } from 'zustand/vanilla'
import type { StoreApi } from 'zustand/vanilla'

import type { AuthSessionDto } from '#/types/api/auth'
import type { UserDto } from '#/types/api/user'

/**
 * - `unknown`: belum dicek sejak aplikasi dibuka (guard akan memanggil refresh).
 * - `authenticated`: access token di memori valid menurut refresh/login terakhir.
 * - `anonymous`: tidak ada sesi (refresh ditolak API, atau sudah keluar).
 * - `offline`: API tidak terjangkau saat refresh. Sesi belum bisa dipastikan.
 */
export type SessionStatus =
  'unknown' | 'authenticated' | 'anonymous' | 'offline'

// D-18: store ini sengaja TIDAK memakai middleware persist. Access token hanya
// hidup di memori tab dan hilang saat reload; refresh token ada di cookie
// HttpOnly yang tidak bisa dibaca JS.
export type AuthStoreState = {
  accessToken: string | null
  /** Epoch ms, dihitung dari `expiresIn`. FE tidak men-decode JWT (§2.1). */
  expiresAt: number | null
  user: UserDto | null
  status: SessionStatus
}

export type AuthStoreActions = {
  setSession: (session: AuthSessionDto, now?: number) => void
  /** Kosongkan token dan pengguna. */
  clear: (status: 'anonymous' | 'offline') => void
  /** Refresh gagal karena jaringan: token dibuang, `user` dipertahankan. */
  markOffline: () => void
  /**
   * Buka offline (S1-FE-12): pasang profil dari cache perangkat selama status
   * `offline` dan belum ada pengguna di memori.
   */
  restoreOfflineUser: (user: UserDto) => void
  /** Perbarui profil sesi yang sedang aktif (pengguna harus sama). */
  updateUser: (user: UserDto) => void
}

export type AuthStore = AuthStoreState & AuthStoreActions

export type AuthStoreApi = StoreApi<AuthStore>

export const defaultInitState: AuthStoreState = {
  accessToken: null,
  expiresAt: null,
  user: null,
  status: 'unknown',
}

export const createAuthStore = (
  initState: AuthStoreState = defaultInitState,
): AuthStoreApi =>
  createStore<AuthStore>()((set) => ({
    ...initState,

    setSession: (session, now = Date.now()) => {
      set({
        accessToken: session.accessToken,
        expiresAt: now + session.expiresIn * 1000,
        user: session.user,
        status: 'authenticated',
      })
    },

    clear: (status) => {
      set({ accessToken: null, expiresAt: null, user: null, status })
    },

    markOffline: () => {
      set({ accessToken: null, expiresAt: null, status: 'offline' })
    },

    restoreOfflineUser: (user) => {
      set((state) =>
        state.status === 'offline' && state.user === null ? { user } : state,
      )
    },

    updateUser: (user) => {
      set((state) => (state.user?.id === user.id ? { user } : state))
    },
  }))

export const authStore = createAuthStore()
