import { createContext, useContext, useRef } from 'react'
import { useStore } from 'zustand'

import type { AuthStore, AuthStoreState, createAuthStore } from './store'
import { authStore } from './store'
import { getAuthCookie } from './cookies'

export type AuthStoreApi = ReturnType<typeof createAuthStore>

export const AuthContext = createContext<AuthStoreApi | null>(null)

export function AuthProvider({ children }: React.PropsWithChildren) {
  const initialized = useRef<boolean | null>(null)

  if (initialized.current === null) {
    const cookie = getAuthCookie()

    if (cookie?.data) {
      authStore.setState({
        is2Fa: cookie.data.is2Fa,
        isSetupCompleted: cookie.data.isSetupCompleted,
        tempToken: cookie.data.tempToken,
        accessToken: cookie.data.accessToken,
        refreshToken: cookie.data.refreshToken,
        userRole: cookie.data.userRole,
        userRegionId: cookie.data.userRegionId,
      })
    }

    initialized.current = true
  }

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

export type { AuthStoreState }
