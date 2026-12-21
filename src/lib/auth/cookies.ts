import { authConfig } from '#/config/auth'
import type { Response } from '#/types/response'

import type { AuthStoreState } from './store'

type SameSite = 'strict' | 'lax' | 'none'

interface CookieOptions {
  maxAge?: number
  path?: string
  sameSite?: SameSite
  secure?: boolean
}

const DEFAULT_MAX_AGE = 60 * 60 * 24 * 7

function serializeValue(value: string) {
  return encodeURIComponent(value)
}

function parseValue<T>(raw: string): T | undefined {
  try {
    return JSON.parse(atob(decodeURIComponent(raw))) as T
  } catch {
    return undefined
  }
}

export function createClientCookie<T>(
  name: string,
  options: CookieOptions = {},
) {
  const resolvedOptions = {
    path: '/',
    maxAge: DEFAULT_MAX_AGE,
    sameSite: 'lax' as SameSite,
    secure: window.location.protocol === 'https:',
    ...options,
  }

  return {
    get(): T | undefined {
      const prefix = `${name}=`
      const cookie = document.cookie
        .split('; ')
        .find((entry) => entry.startsWith(prefix))

      if (!cookie) return undefined

      return parseValue<T>(cookie.slice(prefix.length))
    },

    set(value: T) {
      const parts = [
        `${name}=${serializeValue(btoa(JSON.stringify(value)))}`,
        `path=${resolvedOptions.path}`,
        `max-age=${resolvedOptions.maxAge}`,
        `samesite=${resolvedOptions.sameSite}`,
      ]

      if (resolvedOptions.secure) {
        parts.push('secure')
      }

      document.cookie = parts.join('; ')
    },

    remove() {
      document.cookie = `${name}=; path=${resolvedOptions.path}; max-age=0`
    },
  }
}

export type AuthCookie = Response<AuthStoreState>

const authCookie = createClientCookie<AuthCookie>(authConfig.cookie.name)

export const getAuthCookie = () => authCookie.get()
export const setAuthCookie = (data: AuthCookie) => authCookie.set(data)
export const clearAuthCookie = () => authCookie.remove()
