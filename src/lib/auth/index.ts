import type { AxiosError } from 'axios'
import axios from 'axios'

import { env } from '#/config/env'
import { ApiError } from '#/lib/errors/api-error'
import type { LoginResponse, TokenResponse, UserRole } from '#/types/auth'
import { decodeJWT } from './jwt'
import { clearAuthCookie, getAuthCookie, setAuthCookie } from './cookies'
import type { AuthStoreState } from './store'

export const authHttp = axios.create({
  baseURL: env.API_URL,
})

function extractUserDataFromToken(accessToken: string | null): {
  userRole: UserRole | null
  userRegionId: number | null
} {
  const jwtPayload = accessToken ? decodeJWT(accessToken) : null

  return {
    userRole: jwtPayload?.role ?? null,
    userRegionId: jwtPayload?.regionId ?? null,
  }
}

export async function clearSession() {
  await clearAuthCookie()
}

export async function updateSession(data: AuthStoreState) {
  await setAuthCookie({ data })
}

type ActionResult<TData> = {
  ok: boolean
  message: string | string[] | null
  data: TData | null
}

function toErrorMessage(error: unknown): string | string[] | null {
  if (axios.isAxiosError(error)) {
    const apiError = ApiError.fromAxiosError(error as AxiosError)

    return apiError.getLocalizedMessages(' ')
  }

  return null
}

export async function loginAction(data: {
  username: string
  password: string
}): Promise<ActionResult<AuthStoreState>> {
  try {
    const response = await authHttp.post<LoginResponse>('/auths/login', data)

    const { is2Fa, isSetupCompleted, tempToken, accessToken, refreshToken } =
      response.data.data

    const cookieData: AuthStoreState = {
      is2Fa,
      isSetupCompleted,
      tempToken,
      accessToken,
      refreshToken,
      ...extractUserDataFromToken(accessToken),
    }

    await updateSession(cookieData)

    return { ok: true, message: null, data: cookieData }
  } catch (error) {
    return { ok: false, message: toErrorMessage(error), data: null }
  }
}

export async function refreshTokenAction(): Promise<
  ActionResult<AuthStoreState>
> {
  const authCookie = getAuthCookie()

  if (!authCookie) {
    return { ok: false, message: 'Sesi tidak ditemukan', data: null }
  }

  try {
    const response = await authHttp.post<TokenResponse>('/auths/refresh', {
      refreshToken: authCookie.data.refreshToken,
    })

    const cookieData: AuthStoreState = {
      ...authCookie.data,
      tempToken: null,
      accessToken: response.data.data.accessToken,
      refreshToken: response.data.data.refreshToken,
      ...extractUserDataFromToken(response.data.data.accessToken),
    }

    await updateSession(cookieData)

    return { ok: true, message: null, data: cookieData }
  } catch (error) {
    return { ok: false, message: toErrorMessage(error), data: null }
  }
}

export async function signOutAction(): Promise<ActionResult<null>> {
  const authCookie = getAuthCookie()

  if (!authCookie) {
    return { ok: false, message: 'Sesi tidak ditemukan', data: null }
  }

  try {
    await authHttp.post('/auths/logout', {
      refreshToken: authCookie.data.refreshToken,
    })
  } catch {
    // Logout lokal tetap dilanjutkan walau request ke server gagal.
  } finally {
    await clearAuthCookie()
  }

  return { ok: true, message: null, data: null }
}
