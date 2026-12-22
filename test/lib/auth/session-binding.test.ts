import '../db/structured-clone'
import 'fake-indexeddb/auto'
import type {
  AxiosError,
  AxiosResponse,
  InternalAxiosRequestConfig,
} from 'axios'
import { deleteDB } from 'idb'

import {
  LOCAL_DATA_ERROR_MESSAGE,
  NETWORK_ERROR_MESSAGE,
  authHttp,
  deleteAccountAction,
  establishSession,
  loginAction,
  signOutAction,
  updateSessionUser,
} from '#/lib/auth'
import { authStore, defaultInitState } from '#/lib/auth/store'
import { closeDb } from '#/lib/db/database'
import {
  OWNER_KEY,
  SESSION_USER_KEY,
  getCachedSessionUser,
} from '#/lib/db/owner'
import { DB_NAME } from '#/lib/db/schema'
import { getAll, kvGet, kvSet, put } from '#/lib/db/stores'
import { getQueryClient } from '#/lib/query'
import type { AccountDto } from '#/types/api/account'

import { httpError, makeSession, networkError, ok } from './fixtures'

type Reply = AxiosResponse | AxiosError | Error

let requests: Array<InternalAxiosRequestConfig> = []

function serve(
  routes: Record<string, (config: InternalAxiosRequestConfig) => Reply>,
) {
  authHttp.defaults.adapter = async (config) => {
    requests.push(config)

    const reply = routes[`${config.method} ${config.url}`](config)

    if (reply instanceof Error) throw reply

    return reply
  }
}

const account: AccountDto = {
  id: 'acc-a',
  name: 'Dompet A',
  type: 'cash',
  icon: 'wallet',
  openingBalance: 1,
  balance: 1,
  archivedAt: null,
  createdAt: '2026-12-21T03:00:00.000Z',
  updatedAt: '2026-12-21T03:00:00.000Z',
}

async function seedFor(userId: string) {
  await establishSession(makeSession('t', { id: userId }))
  await put('accounts', account)
  await kvSet('cache.sample', { hash: 'x' })
}

beforeEach(() => {
  requests = []
  authStore.setState(defaultInitState)
  getQueryClient().clear()
})

afterEach(async () => {
  jest.restoreAllMocks()
  await closeDb()
  await deleteDB(DB_NAME)
})

describe('pengikatan data lokal ke pemilik sesi', () => {
  it('masuk sebagai pengguna lain: data pengguna lama tidak muncul lagi', async () => {
    await seedFor('user-a')
    authStore.getState().clear('anonymous') // sesi berakhir tanpa keluar bersih

    await establishSession(makeSession('b', { id: 'user-b' }))

    expect(await getAll('accounts')).toEqual([])
    expect(await kvGet('cache.sample')).toBeUndefined()
    expect(await kvGet<string>(OWNER_KEY)).toBe('user-b')
    expect(authStore.getState().user?.id).toBe('user-b')
  })

  it('masuk ulang sebagai pengguna yang sama: data lokal dipertahankan', async () => {
    await seedFor('user-a')
    authStore.getState().clear('anonymous')

    await establishSession(makeSession('a2', { id: 'user-a' }))

    expect(await getAll('accounts')).toEqual([account])
    expect(await kvGet('cache.sample')).toEqual({ hash: 'x' })
  })

  it('profil disimpan di cache untuk buka offline', async () => {
    const session = makeSession('a', { id: 'user-a' })

    await establishSession(session)

    expect(await getCachedSessionUser()).toEqual(session.user)
  })

  it('penyimpanan lokal gagal: sesi TIDAK dipasang dan login melapor gagal', async () => {
    jest.spyOn(IDBDatabase.prototype, 'transaction').mockImplementation(() => {
      throw new Error('IDB rusak')
    })
    serve({
      'post /auth/login': (config) =>
        ok(config, { data: makeSession('x', { id: 'user-b' }) }),
    })

    const result = await loginAction({ identifier: 'b', password: 'x' })

    expect(result).toMatchObject({
      ok: false,
      message: LOCAL_DATA_ERROR_MESSAGE,
    })
    expect(authStore.getState()).toMatchObject({
      accessToken: null,
      status: 'unknown',
    })
  })
})

describe('signOutAction menghapus data lokal', () => {
  it('IndexedDB, cache query, dan state memori kosong setelah keluar', async () => {
    await seedFor('user-a')
    getQueryClient().setQueryData(['milik-sesi'], { rahasia: true })
    serve({ 'post /auth/logout': (config) => ok(config, null, 204) })

    await signOutAction()

    expect(await getAll('accounts')).toEqual([])
    expect(await kvGet('cache.sample')).toBeUndefined()
    expect(await kvGet(OWNER_KEY)).toBeUndefined()
    expect(getQueryClient().getQueryCache().getAll()).toHaveLength(0)
    expect(authStore.getState()).toMatchObject({
      ...defaultInitState,
      status: 'anonymous',
    })
  })

  it('offline: tetap keluar dan menghapus data lokal', async () => {
    await seedFor('user-a')
    serve({ 'post /auth/logout': (config) => networkError(config) })

    await signOutAction()

    expect(await getAll('accounts')).toEqual([])
    expect(authStore.getState().status).toBe('anonymous')
  })

  it('penghapusan lokal gagal tidak menggagalkan keluar', async () => {
    await seedFor('user-a')
    serve({ 'post /auth/logout': (config) => ok(config, null, 204) })

    jest.spyOn(IDBDatabase.prototype, 'transaction').mockImplementation(() => {
      throw new Error('IDB rusak')
    })

    await expect(signOutAction()).resolves.toBeUndefined()
    expect(authStore.getState().status).toBe('anonymous')
  })
})

describe('deleteAccountAction', () => {
  it('sukses: DELETE /me ber-Bearer + sandi, lalu sesi dan data lokal dibersihkan', async () => {
    await seedFor('user-a')
    authStore.getState().setSession(makeSession('token-a', { id: 'user-a' }))
    serve({ 'delete /me': (config) => ok(config, null, 204) })

    const result = await deleteAccountAction('rahasia123')

    expect(result).toEqual({ ok: true, data: undefined })
    expect(requests).toHaveLength(1)
    expect(requests[0].headers.Authorization).toBe('Bearer token-a')
    expect(requests[0].withCredentials).toBe(true)
    expect(JSON.parse(requests[0].data as string)).toEqual({
      password: 'rahasia123',
    })
    expect(authStore.getState().status).toBe('anonymous')
    expect(authStore.getState().user).toBeNull()
    expect(await getAll('accounts')).toEqual([])
    expect(await kvGet('cache.sample')).toBeUndefined()
  })

  it('sandi salah (401 reauthFailed): satu request, tanpa refresh, data utuh', async () => {
    await seedFor('user-a')
    authStore.getState().setSession(makeSession('token-a', { id: 'user-a' }))
    serve({
      'delete /me': (config) => httpError(config, 401, ['reauthFailed']),
    })

    const result = await deleteAccountAction('salah')

    expect(result).toMatchObject({ ok: false, message: 'Kata sandi salah.' })
    expect(requests.map((config) => config.url)).toEqual(['/me'])
    expect(authStore.getState().status).toBe('authenticated')
    expect(await getAll('accounts')).toEqual([account])
  })

  it('token kedaluwarsa (401 tokenInvalid): refresh sekali lalu coba lagi', async () => {
    authStore.getState().setSession(makeSession('basi', { id: 'user-a' }))
    serve({
      'delete /me': (config) =>
        config.headers.Authorization === 'Bearer baru'
          ? ok(config, null, 204)
          : httpError(config, 401, ['tokenInvalid']),
      'post /auth/refresh': (config) =>
        ok(config, { data: makeSession('baru', { id: 'user-a' }) }),
    })

    const result = await deleteAccountAction('rahasia123')

    expect(result.ok).toBe(true)
    expect(requests.map((config) => `${config.method} ${config.url}`)).toEqual([
      'delete /me',
      'post /auth/refresh',
      'delete /me',
    ])
  })

  it('token hampir habis: refresh dulu sebelum menghapus', async () => {
    authStore
      .getState()
      .setSession(makeSession('hampir', { id: 'user-a' }), Date.now() - 890_000)
    serve({
      'post /auth/refresh': (config) =>
        ok(config, { data: makeSession('segar', { id: 'user-a' }) }),
      'delete /me': (config) => ok(config, null, 204),
    })

    await deleteAccountAction('x')

    expect(requests[1].headers.Authorization).toBe('Bearer segar')
  })

  it('401 kedua setelah refresh tidak diulang lagi', async () => {
    authStore.getState().setSession(makeSession('basi', { id: 'user-a' }))
    serve({
      'delete /me': (config) => httpError(config, 401, ['tokenInvalid']),
      'post /auth/refresh': (config) =>
        ok(config, { data: makeSession('baru', { id: 'user-a' }) }),
    })

    const result = await deleteAccountAction('x')

    expect(result.ok).toBe(false)
    expect(requests.filter((config) => config.url === '/me')).toHaveLength(2)
  })

  it('offline saat sesi perlu diperbarui: pesan jaringan, tidak ada yang dihapus', async () => {
    await seedFor('user-a')
    authStore.getState().markOffline()
    serve({ 'post /auth/refresh': (config) => networkError(config) })

    const result = await deleteAccountAction('x')

    expect(result).toMatchObject({ ok: false, message: NETWORK_ERROR_MESSAGE })
    expect(await getAll('accounts')).toEqual([account])
  })

  it('refresh ditolak: pesan sesi berakhir', async () => {
    authStore.getState().markOffline()
    serve({
      'post /auth/refresh': (config) =>
        httpError(config, 401, ['refreshTokenInvalid']),
    })

    expect(await deleteAccountAction('x')).toMatchObject({
      ok: false,
      message: 'Sesi berakhir. Silakan masuk lagi.',
    })
  })

  it('429 dan error server diteruskan sebagai pesan', async () => {
    authStore.getState().setSession(makeSession('t', { id: 'user-a' }))
    serve({
      'delete /me': (config) => httpError(config, 429, ['tooManyRequests']),
    })

    expect(await deleteAccountAction('x')).toMatchObject({
      ok: false,
      message: 'Terlalu banyak percobaan. Tunggu sebentar lalu coba lagi.',
    })
    expect(authStore.getState().status).toBe('authenticated')
  })
})

describe('updateSessionUser', () => {
  it('memperbarui store dan cache offline', async () => {
    const session = makeSession('a', { id: 'user-a' })

    await establishSession(session)
    await updateSessionUser({ ...session.user, name: 'Nama Baru' })

    expect(authStore.getState().user?.name).toBe('Nama Baru')
    expect((await getCachedSessionUser())?.name).toBe('Nama Baru')
  })

  it('profil identik atau milik pengguna lain diabaikan', async () => {
    const session = makeSession('a', { id: 'user-a' })

    await establishSession(session)
    const before = authStore.getState().user

    await updateSessionUser({ ...session.user })
    await updateSessionUser({ ...session.user, id: 'user-b', name: 'Lain' })

    expect(authStore.getState().user).toBe(before)
  })

  it('tanpa sesi aktif diabaikan', async () => {
    await updateSessionUser(makeSession('a').user)

    expect(authStore.getState().user).toBeNull()
  })

  describe('pendingTimezone dibandingkan per nilai (D-06)', () => {
    const pending = { timezone: 'Asia/Makassar', effectiveOn: '2026-12-23' }
    const marker = { name: 'Penanda cache' }

    async function setup() {
      const session = makeSession('a', { id: 'user-a' })

      await establishSession(session)
      await updateSessionUser({ ...session.user, pendingTimezone: pending })
      // Penanda: cache yang ditulis ulang akan kehilangan nilai ini.
      await kvSet(SESSION_USER_KEY, {
        ...authStore.getState().user,
        ...marker,
      })

      return { user: authStore.getState().user!, session }
    }

    it('respons /me bernilai sama (objek baru): store dan cache tidak ditulis ulang', async () => {
      const { user } = await setup()

      await updateSessionUser({ ...user, pendingTimezone: { ...pending } })

      expect(authStore.getState().user).toBe(user)
      expect(await getCachedSessionUser()).toMatchObject(marker)
    })

    it('effectiveOn atau zona berbeda, atau server mengembalikan null: ditulis', async () => {
      const { user } = await setup()
      const moved = { ...pending, effectiveOn: '2026-12-24' }

      await updateSessionUser({ ...user, pendingTimezone: moved })
      expect(authStore.getState().user?.pendingTimezone).toEqual(moved)
      expect(await getCachedSessionUser()).toMatchObject({
        name: 'Budi',
        pendingTimezone: moved,
      })

      const other = { ...moved, timezone: 'Asia/Jayapura' }

      await updateSessionUser({ ...user, pendingTimezone: other })
      expect(authStore.getState().user?.pendingTimezone).toEqual(other)

      await updateSessionUser({ ...user, pendingTimezone: null })
      expect(authStore.getState().user?.pendingTimezone).toBeNull()
      expect((await getCachedSessionUser())?.pendingTimezone).toBeNull()
    })

    it('refresh token (respons sesi tanpa pendingTimezone) tidak menghapus pending', async () => {
      const { session } = await setup()

      await establishSession({ ...session, accessToken: 'b' })

      expect(authStore.getState().user?.pendingTimezone).toEqual(pending)
      expect((await getCachedSessionUser())?.pendingTimezone).toEqual(pending)
    })

    it('aplikasi dibuka ulang: pending dipulihkan dari cache; yang sudah berlaku dibuang', async () => {
      const { session } = await setup()

      authStore.setState(defaultInitState)
      await establishSession(session)
      expect(authStore.getState().user?.pendingTimezone).toEqual(pending)

      // Worker sudah menerapkan: zona sesi = zona pending.
      authStore.setState(defaultInitState)
      await establishSession(
        makeSession('c', { id: 'user-a', timezone: 'Asia/Makassar' }),
      )
      expect(authStore.getState().user).toMatchObject({
        timezone: 'Asia/Makassar',
        pendingTimezone: null,
      })
    })
  })
})
