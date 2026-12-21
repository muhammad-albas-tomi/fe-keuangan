import type {
  AxiosError,
  AxiosResponse,
  InternalAxiosRequestConfig,
} from 'axios'

import {
  AUTH_LOCK_NAME,
  NETWORK_ERROR_MESSAGE,
  authHttp,
  establishSession,
  loginAction,
  refreshSession,
  registerAction,
  signOutAction,
} from '#/lib/auth'
import { authStore, defaultInitState } from '#/lib/auth/store'
import { ApiError } from '#/lib/errors/api-error'
import { getQueryClient } from '#/lib/query'

import { deferred, httpError, makeSession, networkError, ok } from './fixtures'

type Reply = AxiosResponse | AxiosError | Error
type Route = (config: InternalAxiosRequestConfig) => Reply | Promise<Reply>

let requests: Array<InternalAxiosRequestConfig> = []

function serve(routes: Record<string, Route>) {
  authHttp.defaults.adapter = async (config) => {
    requests.push(config)

    const reply = await routes[config.url ?? ''](config)

    if (reply instanceof Error) throw reply

    return reply
  }
}

function seedCache() {
  getQueryClient().setQueryData(['milik-sesi'], { rahasia: true })
}

function cacheSize() {
  return getQueryClient().getQueryCache().getAll().length
}

const registerInput = {
  email: 'budi@example.com',
  username: 'budi',
  password: 'rahasia123',
  name: 'Budi',
}

describe('lib/auth', () => {
  beforeEach(() => {
    requests = []
    authStore.setState(defaultInitState)
    getQueryClient().clear()
  })

  it('authHttp mengirim cookie (withCredentials) ke API_URL', () => {
    expect(authHttp.defaults.withCredentials).toBe(true)
    expect(authHttp.defaults.baseURL).toBe(
      'https://dev-api-e-boss.gamatecha.space/api/v1',
    )
  })

  describe('registerAction / loginAction', () => {
    it('register sukses: kirim body kontrak lalu pasang sesi di memori', async () => {
      const session = makeSession('access-daftar')
      serve({
        '/auth/register': (config) => ok(config, { data: session }, 201),
      })

      const result = await registerAction(registerInput)

      expect(JSON.parse(requests[0].data as string)).toEqual(registerInput)
      expect(result).toEqual({ ok: true, data: session.user })
      expect(authStore.getState()).toMatchObject({
        accessToken: 'access-daftar',
        user: session.user,
        status: 'authenticated',
      })
      expect(authStore.getState().expiresAt).toBeGreaterThan(Date.now())
    })

    it('login mengirim identifier (email atau username) dan sandi', async () => {
      serve({
        '/auth/login': (config) => ok(config, { data: makeSession('access') }),
      })

      const result = await loginAction({
        identifier: 'budi',
        password: 'rahasia',
      })

      expect(JSON.parse(requests[0].data as string)).toEqual({
        identifier: 'budi',
        password: 'rahasia',
      })
      expect(result.ok).toBe(true)
      expect(authStore.getState().accessToken).toBe('access')
    })

    it('401 invalidCredentials: pesan terlokalisasi, sesi tidak dipasang', async () => {
      serve({
        '/auth/login': (config) =>
          httpError(config, 401, ['invalidCredentials']),
      })

      const result = await loginAction({ identifier: 'budi', password: 'x' })

      expect(result).toMatchObject({
        ok: false,
        message: 'Email/username atau kata sandi salah.',
      })
      expect(!result.ok && result.error).toBeInstanceOf(ApiError)
      expect(authStore.getState().status).toBe('unknown')
    })

    it('409 email dan username bentrok sekaligus: dua error diteruskan', async () => {
      serve({
        '/auth/register': (config) =>
          httpError(config, 409, ['emailTaken', 'usernameTaken']),
      })

      const result = await registerAction(registerInput)

      expect(result.ok).toBe(false)
      if (result.ok) return
      expect(result.message).toBe(
        'Email sudah terdaftar. Username sudah dipakai.',
      )
      expect(result.error.isConflict()).toBe(true)
      expect(result.error.getErrorCodes()).toEqual([
        'emailTaken',
        'usernameTaken',
      ])
    })

    it('429 throttle memakai pesan tooManyRequests', async () => {
      serve({
        '/auth/login': (config) => httpError(config, 429, ['tooManyRequests']),
      })

      const result = await loginAction({ identifier: 'budi', password: 'x' })

      expect(result).toMatchObject({
        ok: false,
        message: 'Terlalu banyak percobaan. Tunggu sebentar lalu coba lagi.',
      })
    })

    it('tanpa respons (offline): pesan jaringan', async () => {
      serve({ '/auth/login': (config) => networkError(config) })

      const result = await loginAction({ identifier: 'budi', password: 'x' })

      expect(result).toMatchObject({
        ok: false,
        message: NETWORK_ERROR_MESSAGE,
      })
    })

    it('error non-axios (bug) tidak ditelan', async () => {
      serve({ '/auth/login': () => new TypeError('bug') })

      await expect(
        loginAction({ identifier: 'budi', password: 'x' }),
      ).rejects.toThrow('bug')
    })
  })

  describe('refreshSession', () => {
    it('sukses: POST /auth/refresh tanpa body lalu pasang sesi', async () => {
      serve({
        '/auth/refresh': (config) => ok(config, { data: makeSession('baru') }),
      })

      await expect(refreshSession()).resolves.toBe('authenticated')

      expect(requests[0].method).toBe('post')
      expect(requests[0].data).toBeUndefined()
      expect(authStore.getState()).toMatchObject({
        accessToken: 'baru',
        status: 'authenticated',
      })
    })

    it.each([
      [401, 'refreshTokenInvalid'],
      [401, 'refreshTokenReused'],
      [403, 'originNotAllowed'],
    ])(
      '%i %s: sesi dan cache query dikosongkan (anonymous)',
      async (status, code) => {
        authStore.getState().setSession(makeSession('lama'))
        seedCache()
        serve({
          '/auth/refresh': (config) => httpError(config, status, [code]),
        })

        await expect(refreshSession()).resolves.toBe('anonymous')

        expect(authStore.getState()).toMatchObject({
          ...defaultInitState,
          status: 'anonymous',
        })
        expect(cacheSize()).toBe(0)
      },
    )

    it.each([
      ['tanpa respons', networkError],
      ['503', (config: InternalAxiosRequestConfig) => httpError(config, 503)],
    ])(
      '%s: status offline, pengguna dan cache dipertahankan',
      async (_label, reply) => {
        const session = makeSession('lama')
        authStore.getState().setSession(session)
        seedCache()
        serve({ '/auth/refresh': reply })

        await expect(refreshSession()).resolves.toBe('offline')

        expect(authStore.getState()).toMatchObject({
          accessToken: null,
          user: session.user,
          status: 'offline',
        })
        expect(cacheSize()).toBe(1)
      },
    )

    it('single-flight: pemanggil bersamaan berbagi satu request', async () => {
      const gate = deferred<Reply>()
      serve({ '/auth/refresh': () => gate.promise })

      const first = refreshSession()
      const second = refreshSession()

      expect(second).toBe(first)
      gate.resolve(
        ok({} as InternalAxiosRequestConfig, { data: makeSession('a') }),
      )
      await expect(Promise.all([first, second])).resolves.toEqual([
        'authenticated',
        'authenticated',
      ])
      expect(requests).toHaveLength(1)

      // Setelah selesai, panggilan berikutnya membuat request baru.
      serve({
        '/auth/refresh': (config) => ok(config, { data: makeSession('b') }),
      })
      await refreshSession()
      expect(requests).toHaveLength(2)
    })

    it('error non-axios dilempar dan single-flight dilepas', async () => {
      serve({ '/auth/refresh': () => new TypeError('bug') })

      await expect(refreshSession()).rejects.toThrow('bug')

      serve({
        '/auth/refresh': (config) => ok(config, { data: makeSession('a') }),
      })
      await expect(refreshSession()).resolves.toBe('authenticated')
    })

    describe('navigator.locks', () => {
      const request = jest.fn((_name: string, task: () => Promise<unknown>) =>
        task(),
      )

      beforeEach(() => {
        request.mockClear()
        Object.defineProperty(navigator, 'locks', {
          configurable: true,
          value: { request },
        })
      })

      afterEach(() => {
        Reflect.deleteProperty(navigator, 'locks')
      })

      it('refresh dan logout dijalankan di bawah Web Lock yang sama', async () => {
        serve({
          '/auth/refresh': (config) => ok(config, { data: makeSession('a') }),
          '/auth/logout': (config) => ok(config, null, 204),
        })

        await refreshSession()
        await signOutAction()

        expect(request.mock.calls.map(([name]) => name)).toEqual([
          AUTH_LOCK_NAME,
          AUTH_LOCK_NAME,
        ])
      })
    })
  })

  describe('signOutAction', () => {
    it('POST /auth/logout lalu kosongkan sesi dan cache', async () => {
      authStore.getState().setSession(makeSession('access'))
      seedCache()
      serve({ '/auth/logout': (config) => ok(config, null, 204) })

      await signOutAction()

      expect(requests.map((config) => config.url)).toEqual(['/auth/logout'])
      expect(authStore.getState().status).toBe('anonymous')
      expect(authStore.getState().accessToken).toBeNull()
      expect(cacheSize()).toBe(0)
    })

    it('request logout gagal (offline) tetap keluar secara lokal', async () => {
      authStore.getState().setSession(makeSession('access'))
      serve({ '/auth/logout': (config) => networkError(config) })

      await expect(signOutAction()).resolves.toBeUndefined()

      expect(authStore.getState().status).toBe('anonymous')
    })

    it('menunggu refresh yang berjalan agar sesi tidak terpasang lagi', async () => {
      const gate = deferred<Reply>()
      serve({
        '/auth/refresh': () => gate.promise,
        '/auth/logout': (config) => ok(config, null, 204),
      })

      const refreshing = refreshSession()
      const signingOut = signOutAction()

      gate.resolve(
        ok({} as InternalAxiosRequestConfig, { data: makeSession('a') }),
      )
      await Promise.all([refreshing, signingOut])

      expect(requests.map((config) => config.url)).toEqual([
        '/auth/refresh',
        '/auth/logout',
      ])
      expect(authStore.getState().status).toBe('anonymous')
    })
  })

  describe('establishSession', () => {
    it('pengguna berbeda dari sesi sebelumnya: cache query dikosongkan', async () => {
      authStore.getState().setSession(makeSession('a', { id: 'user-a' }))
      authStore.getState().markOffline()
      seedCache()

      await establishSession(makeSession('b', { id: 'user-b' }))

      expect(cacheSize()).toBe(0)
      expect(authStore.getState().user?.id).toBe('user-b')
    })

    it('pengguna sama: cache dipertahankan', async () => {
      authStore.getState().setSession(makeSession('a'))
      seedCache()

      await establishSession(makeSession('b'))

      expect(cacheSize()).toBe(1)
    })
  })

  it('token tidak pernah ditulis ke cookie, localStorage, atau sessionStorage', async () => {
    const setItem = jest.spyOn(Storage.prototype, 'setItem')
    const setCookie = jest.spyOn(document, 'cookie', 'set')

    serve({
      '/auth/register': (config) =>
        ok(config, { data: makeSession('t1') }, 201),
      '/auth/login': (config) => ok(config, { data: makeSession('t2') }),
      '/auth/refresh': (config) => ok(config, { data: makeSession('t3') }),
      '/auth/logout': (config) => ok(config, null, 204),
    })

    await registerAction(registerInput)
    await loginAction({ identifier: 'budi@example.com', password: 'x' })
    await refreshSession()
    expect(authStore.getState().accessToken).toBe('t3')
    await signOutAction()

    expect(setItem).not.toHaveBeenCalled()
    expect(setCookie).not.toHaveBeenCalled()
    expect(document.cookie).toBe('')
    expect(localStorage).toHaveLength(0)
    expect(sessionStorage).toHaveLength(0)

    setItem.mockRestore()
    setCookie.mockRestore()
  })
})
