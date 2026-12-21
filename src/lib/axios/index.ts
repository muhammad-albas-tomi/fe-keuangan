import axios from 'axios'
import type { AxiosError, InternalAxiosRequestConfig } from 'axios'

import { env } from '#/config/env'
import { refreshSession } from '#/lib/auth'
import { authStore } from '#/lib/auth/store'
import { ApiError } from '#/lib/errors/api-error'

type RetriableRequestConfig = InternalAxiosRequestConfig & {
  _retry?: boolean
}

/** Klien API ber-Bearer. Endpoint `/auth/*` memakai `authHttp` (`#/lib/auth`). */
export const api = axios.create({
  baseURL: env.API_URL,
})

export type SignInTarget = { redirect?: string; offline?: 1 }

export function signInHref(target: SignInTarget) {
  const params = new URLSearchParams()

  if (target.redirect) params.set('redirect', target.redirect)
  if (target.offline) params.set('offline', String(target.offline))

  const query = params.toString()

  return query ? `/sign-in?${query}` : '/sign-in'
}

export const navigation = {
  // Muat ulang dokumen: state memori lama ikut terbuang.
  toSignIn(target: SignInTarget) {
    window.location.assign(signInHref(target))
  },
}

api.interceptors.request.use((config) => {
  const { accessToken } = authStore.getState()

  if (accessToken) {
    config.headers.Authorization = `Bearer ${accessToken}`
  }

  return config
})

api.interceptors.response.use(undefined, async (error: AxiosError) => {
  const config = error.config as RetriableRequestConfig | undefined

  if (error.response?.status !== 401 || !config || config._retry) {
    throw ApiError.fromAxiosError(error)
  }

  config._retry = true

  // Token sudah diganti refresh lain sejak request ini dikirim: cukup ulangi.
  const { accessToken } = authStore.getState()

  if (accessToken && config.headers.Authorization !== `Bearer ${accessToken}`) {
    return api(config)
  }

  // Single-flight: 401 bersamaan menunggu satu refresh yang sama.
  const result = await refreshSession()

  if (result === 'authenticated') {
    return api(config)
  }

  // Store kosong → cache query ikut dikosongkan (`#/lib/query`).
  authStore.getState().clear(result)
  navigation.toSignIn(
    result === 'offline'
      ? { offline: 1 }
      : {
          redirect:
            window.location.pathname +
            window.location.search +
            window.location.hash,
        },
  )

  throw ApiError.fromAxiosError(error)
})
