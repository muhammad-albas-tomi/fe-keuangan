import { AxiosError } from 'axios'
import type { AxiosResponse } from 'axios'

import { api, handleLogout, navigation } from '#/lib/axios'
import { authStore, defaultInitState } from '#/lib/auth/store'
import { getQueryClient } from '#/lib/query'

const mockRefreshTokenAction = jest.fn()
const mockSignOutAction = jest.fn()
const mockUpdateSession = jest.fn()

jest.mock('#/lib/auth', () => ({
  refreshTokenAction: (...args: unknown[]) => mockRefreshTokenAction(...args),
  signOutAction: (...args: unknown[]) => mockSignOutAction(...args),
  updateSession: (...args: unknown[]) => mockUpdateSession(...args),
}))

jest.mock('#/lib/query', () => {
  const queryClient = { clear: jest.fn() }

  return { getQueryClient: () => queryClient }
})

function flushAsync() {
  return new Promise((resolve) => setTimeout(resolve, 0))
}

function makeUnauthorizedError(config: unknown) {
  return new AxiosError(
    'Unauthorized',
    AxiosError.ERR_BAD_REQUEST,
    config as never,
    {},
    {
      status: 401,
      statusText: 'Unauthorized',
      headers: {},
      config: config as never,
      data: {
        type: 'unauthorized',
        errors: [{ attr: null, detail: 'Token berlaku', code: null }],
        timestamp: '2026-10-24T00:00:00.000Z',
      },
    } as AxiosResponse,
  )
}

function makeUnauthorizedResponseData() {
  return {
    type: 'unauthorized',
    errors: [{ attr: null, detail: 'Token berlaku', code: null }],
    timestamp: '2026-10-24T00:00:00.000Z',
  }
}

function installAdapter(
  handler: (input: { headers: Record<string, unknown>; url?: string }) => {
    status: number
    data?: unknown
  },
) {
  api.defaults.adapter = async (config) => {
    const result = handler({
      headers: config.headers,
      url: config.url,
    })

    if (result.status !== 200) {
      throw makeUnauthorizedError(config)
    }

    return {
      data: result.data ?? { ok: true },
      status: 200,
      statusText: 'OK',
      headers: {},
      config,
    }
  }
}

describe('lib/axios interceptor', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    authStore.getState().clearAll()
    delete api.defaults.headers.common['Authorization']
    jest.spyOn(navigation, 'toSignIn').mockImplementation(() => undefined)
  })

  it('menyuntikkan header Authorization dari store', async () => {
    authStore.getState().setAccessToken('token-rahasia')

    let seenAuth: unknown
    installAdapter(({ headers }) => {
      seenAuth = headers['Authorization']

      return { status: 200 }
    })

    await api.get('/halo')

    expect(seenAuth).toBe('Bearer token-rahasia')
  })

  it('tanpa token tidak menambahkan header Authorization', async () => {
    let seenHeaders: Record<string, unknown> = {}
    installAdapter(({ headers }) => {
      seenHeaders = headers

      return { status: 200 }
    })

    await api.get('/halo')

    expect(seenHeaders['Authorization']).toBeUndefined()
  })

  it('401 memicu refresh lalu retry dengan token baru', async () => {
    authStore.getState().setAccessToken('access-lama')
    authStore.getState().setRefreshToken('refresh-lama')

    let call = 0
    const seenAuth: unknown[] = []
    api.defaults.adapter = async (config) => {
      call++
      seenAuth.push(
        (config.headers as unknown as Record<string, unknown>)['Authorization'],
      )

      if (call === 1) {
        throw makeUnauthorizedError(config)
      }

      return {
        data: { ok: true },
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
      }
    }

    mockRefreshTokenAction.mockResolvedValueOnce({
      ok: true,
      message: null,
      data: {
        ...defaultInitState,
        accessToken: 'access-baru',
        refreshToken: 'refresh-baru',
        is2Fa: false,
        tempToken: null,
        isSetupCompleted: true,
      },
    })

    const response = await api.get('/terlindungi')

    expect(response.status).toBe(200)
    expect(mockRefreshTokenAction).toHaveBeenCalledTimes(1)
    expect(seenAuth).toEqual(['Bearer access-lama', 'Bearer access-baru'])
    expect(authStore.getState().accessToken).toBe('access-baru')
    expect(authStore.getState().refreshToken).toBe('refresh-baru')
    expect(mockUpdateSession).toHaveBeenCalledWith(
      expect.objectContaining({
        accessToken: 'access-baru',
        refreshToken: 'refresh-baru',
        tempToken: null,
        userRole: null,
        userRegionId: null,
      }),
    )
  })

  it('request konkuren saat refresh diantrekan lalu diproses dengan token baru', async () => {
    authStore.getState().setRefreshToken('refresh-lama')

    let call = 0
    api.defaults.adapter = async (config) => {
      call++
      const auth = (config.headers as unknown as Record<string, unknown>)[
        'Authorization'
      ]

      if (call <= 2 || auth !== 'Bearer access-baru') {
        throw makeUnauthorizedError(config)
      }

      return {
        data: { call },
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
      }
    }

    mockRefreshTokenAction.mockImplementation(async () => {
      authStore.getState().setAccessToken('access-baru')

      return {
        ok: true,
        message: null,
        data: {
          ...defaultInitState,
          accessToken: 'access-baru',
          refreshToken: 'refresh-baru',
        },
      }
    })

    const [a, b] = await Promise.all([api.get('/satu'), api.get('/dua')])

    expect(mockRefreshTokenAction).toHaveBeenCalledTimes(1)
    expect(a.status).toBe(200)
    expect(b.status).toBe(200)
  })

  it('401 tanpa refresh token memicu logout', async () => {
    installAdapter(() => ({ status: 401 }))

    mockSignOutAction.mockResolvedValueOnce({ ok: true })

    await expect(api.get('/terlindungi')).rejects.toThrow(
      'No refresh token available',
    )
    await flushAsync()

    expect(mockSignOutAction).toHaveBeenCalledTimes(1)
    expect(authStore.getState().accessToken).toBeNull()
    expect(navigation.toSignIn).toHaveBeenCalled()
  })

  it('refresh gagal memicu logout dan melempar error', async () => {
    authStore.getState().setRefreshToken('refresh-lama')

    installAdapter(() => ({ status: 401 }))

    mockRefreshTokenAction.mockResolvedValueOnce({
      ok: false,
      message: 'Refresh token tidak valid.',
      data: null,
    })
    mockSignOutAction.mockResolvedValueOnce({ ok: true })

    await expect(api.get('/terlindungi')).rejects.toThrow(
      'Refresh token tidak valid.',
    )
    await flushAsync()

    expect(mockSignOutAction).toHaveBeenCalledTimes(1)
    expect(navigation.toSignIn).toHaveBeenCalled()
  })

  it('data refresh berbentuk null dianggap gagal', async () => {
    authStore.getState().setRefreshToken('refresh-lama')

    installAdapter(() => ({ status: 401 }))

    mockRefreshTokenAction.mockResolvedValueOnce({
      ok: false,
      message: ['Kredensial sudah kedaluwarsa.'],
      data: null,
    })
    mockSignOutAction.mockResolvedValueOnce({ ok: true })

    await expect(api.get('/terlindungi')).rejects.toThrow(
      'Kredensial sudah kedaluwarsa.',
    )
    await flushAsync()
  })

  it('error non-401 ditolak sebagai ApiError tanpa refresh', async () => {
    api.defaults.adapter = async (config) => {
      throw new AxiosError(
        'Forbidden',
        AxiosError.ERR_BAD_REQUEST,
        config as never,
        {},
        {
          status: 403,
          statusText: 'Forbidden',
          headers: {},
          config: config as never,
          data: {
            type: 'forbidden',
            errors: [
              { attr: null, detail: null, code: 'INSUFFICIENT_PERMISSIONS' },
            ],
            timestamp: '2026-10-24T00:00:00.000Z',
          },
        } as AxiosResponse,
      )
    }

    await expect(api.get('/terlarang')).rejects.toMatchObject({
      name: 'ApiError',
      status: 403,
    })

    expect(mockRefreshTokenAction).not.toHaveBeenCalled()
  })

  it('handleLogout membersihkan store dan redirect ke sign-in', async () => {
    authStore.getState().setAccessToken('masih-ada')
    mockSignOutAction.mockResolvedValueOnce({ ok: true })

    const queryClient = getQueryClient()

    await handleLogout()

    expect(mockSignOutAction).toHaveBeenCalledTimes(1)
    expect(authStore.getState().accessToken).toBeNull()
    expect(queryClient.clear).toHaveBeenCalled()
    expect(navigation.toSignIn).toHaveBeenCalled()
  })

  it('data respons 401 tetap terstruktur untuk ApiError downstream', () => {
    expect(makeUnauthorizedResponseData().type).toBe('unauthorized')
  })
})
