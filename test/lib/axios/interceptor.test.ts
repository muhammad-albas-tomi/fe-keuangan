import type { AxiosResponse, InternalAxiosRequestConfig } from 'axios'

import { authHttp } from '#/lib/auth'
import { authStore, defaultInitState } from '#/lib/auth/store'
import { api, navigation, signInHref } from '#/lib/axios'
import { ApiError } from '#/lib/errors/api-error'
import { getQueryClient } from '#/lib/query'

import {
  deferred,
  httpError,
  makeSession,
  networkError,
  ok,
} from '../auth/fixtures'

let validToken = 'access-baru'
let refreshCalls = 0
let refreshReply: (
  config: InternalAxiosRequestConfig,
) => AxiosResponse | Error | Promise<AxiosResponse | Error>
let seenAuth: Array<unknown> = []

function serveApi(
  before: (config: InternalAxiosRequestConfig) => void = () => undefined,
) {
  api.defaults.adapter = async (config) => {
    seenAuth.push(config.headers.Authorization)
    before(config)

    if (config.url === '/terlarang') throw httpError(config, 403)
    if (config.headers.Authorization !== `Bearer ${validToken}`) {
      throw httpError(config, 401, ['tokenInvalid'])
    }

    return ok(config, { url: config.url })
  }
}

function refreshWith(token: string) {
  return (config: InternalAxiosRequestConfig) =>
    ok(config, { data: makeSession(token) })
}

describe('lib/axios interceptor', () => {
  let toSignIn: jest.SpyInstance

  beforeEach(() => {
    validToken = 'access-baru'
    refreshCalls = 0
    seenAuth = []
    refreshReply = refreshWith('access-baru')
    authStore.setState(defaultInitState)
    getQueryClient().clear()
    toSignIn = jest
      .spyOn(navigation, 'toSignIn')
      .mockImplementation(() => undefined)
    authHttp.defaults.adapter = async (config) => {
      refreshCalls++

      const reply = await refreshReply(config)

      if (reply instanceof Error) throw reply

      return reply
    }
    serveApi()
  })

  afterEach(() => {
    toSignIn.mockRestore()
  })

  it('tanpa token di memori tidak mengirim header Authorization', async () => {
    // Tanpa token: header tidak dikirim; 401 memulihkan sesi lewat refresh.
    await api.get('/halo')

    expect(seenAuth).toEqual([undefined, 'Bearer access-baru'])
  })

  it('401 → refresh sekali → ulangi request dengan token baru', async () => {
    authStore.getState().setSession(makeSession('access-lama'))

    const response = await api.get('/terlindungi')

    expect(response.data).toEqual({ url: '/terlindungi' })
    expect(refreshCalls).toBe(1)
    expect(seenAuth).toEqual(['Bearer access-lama', 'Bearer access-baru'])
    expect(toSignIn).not.toHaveBeenCalled()
  })

  it('dua 401 bersamaan hanya memicu satu refresh', async () => {
    authStore.getState().setSession(makeSession('access-lama'))
    const gate = deferred<AxiosResponse>()
    refreshReply = () => gate.promise

    const both = Promise.all([api.get('/satu'), api.get('/dua')])

    // Batas task (bukan jeda waktu): semua microtask selesai, jadi kedua
    // request sudah mendapat 401 dan sedang menunggu refresh sebelum gate dibuka.
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(seenAuth).toEqual(['Bearer access-lama', 'Bearer access-lama'])
    gate.resolve(
      ok({} as InternalAxiosRequestConfig, {
        data: makeSession('access-baru'),
      }),
    )

    const [a, b] = await both

    expect(refreshCalls).toBe(1)
    expect(a.data).toEqual({ url: '/satu' })
    expect(b.data).toEqual({ url: '/dua' })
  })

  it('refresh ditolak: sesi dan cache dikosongkan lalu ke /sign-in?redirect=', async () => {
    authStore.getState().setSession(makeSession('access-lama'))
    getQueryClient().setQueryData(['milik-sesi'], 1)
    refreshReply = (config) => httpError(config, 401, ['refreshTokenReused'])
    window.history.replaceState(null, '', '/akun?tab=arsip')

    await expect(api.get('/terlindungi')).rejects.toMatchObject({
      name: 'ApiError',
      status: 401,
    })

    expect(refreshCalls).toBe(1)
    expect(authStore.getState()).toMatchObject({
      ...defaultInitState,
      status: 'anonymous',
    })
    expect(getQueryClient().getQueryCache().getAll()).toHaveLength(0)
    expect(toSignIn).toHaveBeenCalledWith({ redirect: '/akun?tab=arsip' })

    window.history.replaceState(null, '', '/')
  })

  it('refresh gagal karena jaringan: sesi dikosongkan lalu ke /sign-in?offline=1', async () => {
    authStore.getState().setSession(makeSession('access-lama'))
    refreshReply = (config) => networkError(config)

    await expect(api.get('/terlindungi')).rejects.toBeInstanceOf(ApiError)

    expect(authStore.getState()).toMatchObject({
      accessToken: null,
      user: null,
      status: 'offline',
    })
    expect(toSignIn).toHaveBeenCalledWith({ offline: 1 })
  })

  it('401 lagi setelah diulang tidak memicu refresh kedua', async () => {
    authStore.getState().setSession(makeSession('access-lama'))
    validToken = 'tidak-pernah-cocok'

    await expect(api.get('/terlindungi')).rejects.toMatchObject({
      status: 401,
    })

    expect(refreshCalls).toBe(1)
    expect(seenAuth).toHaveLength(2)
  })

  it('token sudah diganti refresh lain sejak request dikirim: ulangi tanpa refresh', async () => {
    authStore.getState().setSession(makeSession('access-lama'))
    serveApi(() => {
      authStore.getState().setSession(makeSession('access-baru'))
    })

    await expect(api.get('/terlindungi')).resolves.toMatchObject({
      status: 200,
    })

    expect(refreshCalls).toBe(0)
    expect(seenAuth).toEqual(['Bearer access-lama', 'Bearer access-baru'])
  })

  it('error non-401 diteruskan sebagai ApiError tanpa refresh', async () => {
    authStore.getState().setSession(makeSession('access-baru'))

    await expect(api.get('/terlarang')).rejects.toMatchObject({
      name: 'ApiError',
      status: 403,
    })

    expect(refreshCalls).toBe(0)
  })

  it('signInHref menyusun query redirect/offline', () => {
    expect(signInHref({})).toBe('/sign-in')
    expect(signInHref({ redirect: '/akun?tab=arsip' })).toBe(
      '/sign-in?redirect=%2Fakun%3Ftab%3Darsip',
    )
    expect(signInHref({ offline: 1 })).toBe('/sign-in?offline=1')
  })
})
