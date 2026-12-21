import '../db/structured-clone'
import 'fake-indexeddb/auto'
import type {
  AxiosError,
  AxiosResponse,
  InternalAxiosRequestConfig,
} from 'axios'
import { deleteDB } from 'idb'

import {
  authHttp,
  establishSession,
  loginAction,
  refreshSession,
  registerAction,
  signOutAction,
} from '#/lib/auth'
import { openOffline } from '#/lib/auth/offline'
import { authStore, defaultInitState } from '#/lib/auth/store'
import { closeDb } from '#/lib/db/database'
import { cacheSessionUser, ensureOwner } from '#/lib/db/owner'
import { DB_NAME } from '#/lib/db/schema'
import { getAll, kvGet, kvSet, put } from '#/lib/db/stores'
import { PIN_KV_KEY, getPinStatus, resetFailures } from '#/lib/lock/pin'
import type * as PinModule from '#/lib/lock/pin'
import type { PinRecord } from '#/lib/lock/pin'
import { defaultLockState, lockStore } from '#/lib/lock/store'
import { getQueryClient } from '#/lib/query'
import type { AccountDto } from '#/types/api/account'

import { httpError, makeSession, makeUser, networkError, ok } from './fixtures'

jest.mock('#/lib/lock/pin', () => {
  const actual = jest.requireActual<typeof PinModule>('#/lib/lock/pin')

  return {
    ...actual,
    getPinStatus: jest.fn(actual.getPinStatus),
    resetFailures: jest.fn(actual.resetFailures),
  }
})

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

// Isi hash tidak diperiksa di sini; hanya hitungan salah yang relevan.
function pinRecord(failedAttempts: number): PinRecord {
  return { hash: 'aGFzaA==', salt: 'c2FsdA==', iterations: 1, failedAttempts }
}

async function seedDevice(userId: string, failedAttempts = 0) {
  await establishSession(makeSession('t', { id: userId }))
  await put('accounts', account)
  await kvSet(PIN_KV_KEY, pinRecord(failedAttempts))
}

const pinAttempts = async () =>
  (await kvGet<PinRecord | undefined>(PIN_KV_KEY))?.failedAttempts

beforeEach(() => {
  requests = []
  authStore.setState(defaultInitState)
  lockStore.setState(defaultLockState)
  getQueryClient().clear()
})

afterEach(async () => {
  jest.restoreAllMocks()
  await closeDb()
  await deleteDB(DB_NAME)
})

describe('signOutAction({ keepLocalData: true }) (K-6)', () => {
  it('mengakhiri sesi di server dan memori, data lokal dan PIN tetap', async () => {
    await seedDevice('user-a', 5)
    getQueryClient().setQueryData(['milik-sesi'], { rahasia: true })
    serve({ 'post /auth/logout': (config) => ok(config, {}, 204) })

    await signOutAction({ keepLocalData: true })

    expect(requests.map(({ url }) => url)).toEqual(['/auth/logout'])
    expect(authStore.getState()).toMatchObject({
      accessToken: null,
      user: null,
      status: 'anonymous',
    })
    expect(getQueryClient().getQueryCache().getAll()).toHaveLength(0)
    expect(await getAll('accounts')).toEqual([account])
    expect(await pinAttempts()).toBe(5)
    expect(await kvGet('session.owner')).toBe('user-a')
  })

  it('offline: sesi lokal tetap dikosongkan, data tetap', async () => {
    await seedDevice('user-a', 5)
    serve({ 'post /auth/logout': (config) => networkError(config) })

    await signOutAction({ keepLocalData: true })

    expect(authStore.getState().status).toBe('anonymous')
    expect(await getAll('accounts')).toEqual([account])
  })

  it('tanpa opsi (keluar manual): data lokal dan PIN dihapus', async () => {
    await seedDevice('user-a', 2)
    serve({ 'post /auth/logout': (config) => ok(config, {}, 204) })

    await signOutAction()

    expect(await getAll('accounts')).toEqual([])
    expect(await kvGet(PIN_KV_KEY)).toBeUndefined()
  })
})

describe('masuk ulang online setelah PIN terkunci', () => {
  const credentials = { identifier: 'budi', password: 'rahasia' }

  it('login pemilik yang sama: hitungan salah kembali 0 dan gerbang terbuka', async () => {
    await seedDevice('user-a', 5)
    authStore.setState(defaultInitState)
    lockStore.setState(defaultLockState)
    expect((await getPinStatus()).locked).toBe(true)
    serve({
      'post /auth/login': (config) =>
        ok(config, { data: makeSession('baru', { id: 'user-a' }) }),
    })

    expect((await loginAction(credentials)).ok).toBe(true)

    expect(await pinAttempts()).toBe(0)
    expect((await getPinStatus()).locked).toBe(false)
    expect(lockStore.getState().locked).toBe(false)
    expect(await getAll('accounts')).toEqual([account])
  })

  it('login pengguna lain: data dan PIN lama terhapus, tidak ada yang direset', async () => {
    await seedDevice('user-a', 5)
    serve({
      'post /auth/login': (config) =>
        ok(config, { data: makeSession('baru', { id: 'user-b' }) }),
    })

    await loginAction(credentials)

    expect(await kvGet(PIN_KV_KEY)).toBeUndefined()
    expect(await getAll('accounts')).toEqual([])
    expect(lockStore.getState().locked).toBe(false)
  })

  it('login gagal: hitungan dan kunci tidak berubah', async () => {
    await seedDevice('user-a', 5)
    serve({
      'post /auth/login': (config) =>
        httpError(config, 401, ['invalidCredentials']),
    })

    expect((await loginAction(credentials)).ok).toBe(false)

    expect(await pinAttempts()).toBe(5)
    expect(lockStore.getState().locked).toBe(true)
  })

  it('daftar akun baru: gerbang terbuka (PIN dibuat setelahnya)', async () => {
    serve({
      'post /auth/register': (config) =>
        ok(config, { data: makeSession('baru') }, 201),
    })

    await registerAction({
      email: 'budi@example.com',
      username: 'budi',
      password: 'rahasia123',
      name: 'Budi',
    })

    expect(lockStore.getState().locked).toBe(false)
  })

  it('refresh senyap (cookie) TIDAK mereset hitungan dan TIDAK membuka gerbang', async () => {
    await seedDevice('user-a', 5)
    authStore.setState(defaultInitState)
    serve({
      'post /auth/refresh': (config) =>
        ok(config, { data: makeSession('segar', { id: 'user-a' }) }),
    })

    await expect(refreshSession()).resolves.toBe('authenticated')

    expect(await pinAttempts()).toBe(5)
    expect(lockStore.getState().locked).toBe(true)
  })

  it('gagal mengikat data lokal: sesi tidak dipasang dan gerbang tetap', async () => {
    await seedDevice('user-a', 5)
    authStore.setState(defaultInitState)
    serve({
      'post /auth/login': (config) =>
        ok(config, { data: makeSession('baru', { id: 'user-a' }) }),
    })
    // Penyimpanan rusak tepat saat reset hitungan.
    jest.mocked(resetFailures).mockRejectedValueOnce(new Error('rusak'))

    const result = await loginAction(credentials)

    expect(result.ok).toBe(false)
    expect(authStore.getState().status).toBe('unknown')
    expect(lockStore.getState().locked).toBe(true)
  })
})

describe('openOffline', () => {
  const user = makeUser({ id: 'user-a' })

  async function seedCached({ pin = true } = {}) {
    await ensureOwner(user.id)
    await cacheSessionUser(user)

    if (pin) await kvSet(PIN_KV_KEY, pinRecord(0))
  }

  it('profil cache + PIN: memasang profil, status tetap offline tanpa token', async () => {
    await seedCached()
    authStore.getState().markOffline()

    await expect(openOffline()).resolves.toBe(true)

    expect(authStore.getState()).toMatchObject({
      status: 'offline',
      accessToken: null,
      user,
    })
  })

  it('tanpa PIN: tidak boleh dibuka dan profil tidak dipasang', async () => {
    await seedCached({ pin: false })
    authStore.getState().markOffline()

    await expect(openOffline()).resolves.toBe(false)

    expect(authStore.getState().user).toBeNull()
  })

  it('tanpa profil cache: tidak boleh dibuka', async () => {
    await kvSet(PIN_KV_KEY, pinRecord(0))

    await expect(openOffline()).resolves.toBe(false)
  })

  it('penyimpanan tidak terbaca: tidak boleh dibuka', async () => {
    await seedCached()
    jest.mocked(getPinStatus).mockRejectedValueOnce(new Error('rusak'))

    await expect(openOffline()).resolves.toBe(false)
  })

  it('restoreOfflineUser tidak menimpa pengguna yang sudah ada atau status lain', () => {
    authStore.getState().setSession(makeSession('t', { id: 'lain' }))
    authStore.getState().restoreOfflineUser(user)

    expect(authStore.getState().user?.id).toBe('lain')

    authStore.setState({ ...defaultInitState, status: 'anonymous' })
    authStore.getState().restoreOfflineUser(user)

    expect(authStore.getState().user).toBeNull()
  })
})
