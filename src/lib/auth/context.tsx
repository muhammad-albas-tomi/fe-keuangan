import { createContext, useContext } from 'react'
import { useStore } from 'zustand'

import type { AuthStore, AuthStoreApi, AuthStoreState } from './store'
import { authStore } from './store'

export const AuthContext = createContext<AuthStoreApi | null>(null)

// Sesi tidak dipulihkan dari penyimpanan apa pun (D-18). Status awal `unknown`
// diselesaikan guard rute lewat `refreshSession()`.
export function AuthProvider({ children }: React.PropsWithChildren) {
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
