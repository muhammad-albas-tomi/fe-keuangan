import type { AxiosError, InternalAxiosRequestConfig } from 'axios'
import axios from 'axios'

import { env } from '#/config/env'
import { ApiError } from '#/lib/errors/api-error'
import { getQueryClient } from '#/lib/query'
import { authStore } from '#/lib/auth/store'
import { decodeJWT } from '#/lib/auth/jwt'
import type { UserRole } from '#/types/auth'
import { refreshTokenAction, signOutAction, updateSession } from '#/lib/auth'

type RetriableRequestConfig = InternalAxiosRequestConfig & {
  _retry?: boolean
}

export const instance = axios.create()

export const api = axios.create({
  baseURL: env.API_URL,
})

let isRefreshing = false
let failedQueue: Array<{
  resolve: (value?: unknown) => void
  reject: (reason?: unknown) => void
}> = []

const processQueue = (
  error: AxiosError | null,
  token: string | null = null,
) => {
  failedQueue.forEach((prom) => {
    if (error) {
      prom.reject(error)
    } else {
      prom.resolve(token)
    }
  })

  failedQueue = []
}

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

api.interceptors.request.use((config) => {
  const authToken = authStore.getState().accessToken
  const headers = config.headers

  if (authToken) {
    headers['Authorization'] = `Bearer ${authToken}`
  }

  return {
    ...config,
    headers,
  }
})

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const originalRequest = error.config as RetriableRequestConfig

    if (error.response?.status === 401 && !originalRequest._retry) {
      if (isRefreshing) {
        return new Promise(function (resolve, reject) {
          failedQueue.push({ resolve, reject })
        })
          .then((token) => {
            originalRequest.headers['Authorization'] = 'Bearer ' + token

            return api(originalRequest)
          })
          .catch((err) => {
            return Promise.reject(err)
          })
      }

      originalRequest._retry = true
      isRefreshing = true

      return new Promise(function (resolve, reject) {
        const refreshToken = authStore.getState().refreshToken

        if (!refreshToken) {
          const noTokenError = new Error(
            'No refresh token available',
          ) as Partial<AxiosError>

          noTokenError.isAxiosError = true
          noTokenError.config = originalRequest
          processQueue(noTokenError as AxiosError, null)
          reject(noTokenError)
          handleLogout()
          isRefreshing = false

          return
        }

        refreshTokenAction()
          .then(async (response) => {
            if (response.data === null) {
              const message = Array.isArray(response.message)
                ? response.message.join('. ')
                : response.message

              throw new Error(
                message || 'Terjadi kesalahan saat refresh token.',
              )
            }

            authStore.getState().setAccessToken(response.data.accessToken)
            authStore.getState().setRefreshToken(response.data.refreshToken)

            await updateSession({
              is2Fa: response.data.is2Fa,
              tempToken: response.data.tempToken,
              isSetupCompleted: response.data.isSetupCompleted,
              accessToken: response.data.accessToken,
              refreshToken: response.data.refreshToken,
              ...extractUserDataFromToken(response.data.accessToken),
            })

            const authorization = `Bearer ${response.data.accessToken}`

            api.defaults.headers.common['Authorization'] = authorization
            originalRequest.headers['Authorization'] = authorization
            processQueue(null, response.data.accessToken)
            resolve(api(originalRequest))
          })
          .catch((err) => {
            processQueue(err, null)
            reject(err)
            handleLogout()
          })
          .finally(() => {
            isRefreshing = false
          })
      })
    }

    const apiError = ApiError.fromAxiosError(error as AxiosError)

    return Promise.reject(apiError)
  },
)

export const navigation = {
  toSignIn() {
    window.location.assign('/sign-in')
  },
}

export async function handleLogout() {
  await signOutAction()

  authStore.getState().clearAll()

  const queryClient = getQueryClient()

  queryClient.clear()

  navigation.toSignIn()
}
