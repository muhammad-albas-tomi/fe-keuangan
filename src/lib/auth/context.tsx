import { createContext, useContext, useEffect } from 'react'
import { useStore } from 'zustand'

import { watchPendingTimezone } from '#/lib/profile/pending-timezone'

import type { AuthStore, AuthStoreApi, AuthStoreState } from './store'
import { authStore } from './store'

export const AuthContext = createContext<AuthStoreApi | null>(null)

// Sesi tidak dipulihkan dari penyimpanan apa pun (D-18). Status awal `unknown`
// diselesaikan guard rute lewat `refreshSession()`.
export function AuthProvider({ children }: React.PropsWithChildren) {
  // Zona waktu tertunda (D-06) yang sudah jatuh tempo: ambil ulang profil saat
  // aplikasi dibuka atau tab kembali terlihat, agar sesi memakai zona baru.
  useEffect(() => watchPendingTimezone(), [])

  return (
    <AuthContext.Provider value={authStore}>{children}</AuthContext.Provider>
  )
}

export function useAuth<T>(selector: (store: AuthStore) => T): T {
  const store = useContext(AuthContext)

  if (store === null) {
    throw new Error('useAuth must be used within an AuthProvider')
  }

  return useStore(store, selector)
}

export type { AuthStoreApi, AuthStoreState }
