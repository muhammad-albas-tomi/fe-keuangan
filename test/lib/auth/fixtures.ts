import { AxiosError } from 'axios'
import type { AxiosResponse, InternalAxiosRequestConfig } from 'axios'

import type { AuthSessionDto } from '#/types/api/auth'
import type { UserDto } from '#/types/api/user'

export function makeUser(overrides: Partial<UserDto> = {}): UserDto {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    email: 'budi@example.com',
    username: 'budi',
    name: 'Budi',
    timezone: 'Asia/Jakarta',
    periodStartDay: 1,
    createdAt: '2026-12-21T03:00:00.000Z',
    ...overrides,
  }
}

export function makeSession(
  accessToken: string,
  overrides: Partial<UserDto> = {},
): AuthSessionDto {
  return { accessToken, expiresIn: 900, user: makeUser(overrides) }
}

export function ok(
  config: InternalAxiosRequestConfig,
  data: unknown,
  status = 200,
): AxiosResponse {
  return { data, status, statusText: 'OK', headers: {}, config }
}

/** Error HTTP berformat LazyNest `{type, errors[], timestamp}`. */
export function httpError(
  config: InternalAxiosRequestConfig,
  status: number,
  codes: Array<string> = [],
): AxiosError {
  const response = {
    status,
    statusText: String(status),
    headers: {},
    config,
    data: {
      type: status === 400 ? 'validationError' : 'clientError',
      errors: codes.map((code) => ({ code, detail: code, attr: null })),
      timestamp: '2026-12-21T03:00:00.000Z',
    },
  } as AxiosResponse

  return new AxiosError(
    `HTTP ${status}`,
    AxiosError.ERR_BAD_REQUEST,
    config,
    {},
    response,
  )
}

/** Request tidak mendapat respons sama sekali (offline, DNS, CORS). */
export function networkError(config: InternalAxiosRequestConfig): AxiosError {
  return new AxiosError('Network Error', AxiosError.ERR_NETWORK, config, {})
}

export function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((res) => {
    resolve = res
  })

  return { promise, resolve }
}
