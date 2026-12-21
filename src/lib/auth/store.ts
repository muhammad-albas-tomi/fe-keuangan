import { createStore } from 'zustand/vanilla'

import type { UserRole } from '#/types/auth'

export type AuthStoreState = {
  is2Fa: boolean
  isSetupCompleted: boolean
  tempToken: string | null
  accessToken: string | null
  refreshToken: string | null
  userRole: UserRole | null
  userRegionId: number | null
}

export type AuthStoreActions = {
  setAccessToken: (token: string | null) => void
  clearAccessToken: () => void
  setRefreshToken: (token: string | null) => void
  clearRefreshToken: () => void
  clearAll: () => void
  setTwoFactorEnabled: (enabled: boolean) => void
  setIsSetupCompleted: (completed: boolean) => void
}

export type AuthStore = AuthStoreState & AuthStoreActions

export const defaultInitState: AuthStoreState = {
  accessToken: null,
  refreshToken: null,
  is2Fa: false,
  isSetupCompleted: false,
  tempToken: null,
  userRole: null,
  userRegionId: null,
}

export const createAuthStore = (
  initState: AuthStoreState = defaultInitState,
) => {
  return createStore<AuthStore>()((set) => ({
    ...initState,

    setAccessToken: (token: string | null) => {
      set(() => ({ accessToken: token }))
    },

    clearAccessToken: () => {
      set(() => ({ accessToken: null }))
    },

    setRefreshToken: (token: string | null) => {
      set(() => ({ refreshToken: token }))
    },

    clearRefreshToken: () => {
      set(() => ({ refreshToken: null }))
    },

    clearAll: () => {
      set(() => ({
        accessToken: null,
        refreshToken: null,
        is2Fa: false,
      }))
    },

    setTwoFactorEnabled: (enabled: boolean) => {
      set(() => ({ is2Fa: enabled }))
    },

    setIsSetupCompleted: (completed: boolean) => {
      set(() => ({ isSetupCompleted: completed }))
    },
  }))
}

export const authStore = createAuthStore()
