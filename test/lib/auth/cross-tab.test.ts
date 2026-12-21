import './../db/structured-clone'
import 'fake-indexeddb/auto'
import { deleteDB } from 'idb'

import type * as AuthModule from '#/lib/auth'
import type * as AuthStoreModule from '#/lib/auth/store'
import type * as QueryModule from '#/lib/query'

import { closeDb } from '#/lib/db/database'
import { OWNER_KEY, ensureOwner, getCachedSessionUser } from '#/lib/db/owner'
import { DB_NAME } from '#/lib/db/schema'
import { getAll, kvGet, put } from '#/lib/db/stores'
import type { AccountDto } from '#/types/api/account'

import { makeSession, ok } from './fixtures'

// Dua "tab" = dua instans modul terisolasi (store, single-flight, kanal
// masing-masing) yang berbagi Web Lock, BroadcastChannel, dan server.

type Listener = (event: { data: unknown }) => void

const channels = new Set<FakeBroadcastChannel>()

class FakeBroadcastChannel {
  private listeners: Array<Listener> = []

  constructor(readonly name: string) {
    channels.add(this)
  }

  addEventListener(_type: 'message', listener: Listener) {
    this.listeners.push(listener)
  }

  postMessage(message: unknown) {
    const data: unknown = JSON.parse(JSON.stringify(message))

    channels.forEach((channel) => {
      if (channel === this || channel.name !== this.name) return
      queueMicrotask(() => channel.listeners.forEach((fn) => fn({ data })))
    })
  }
}

type FakeLocks = {
  names: Array<string>
  request: (name: string, task: () => Promise<unknown>) => Promise<unknown>
}

/** Mutex antrean seperti LockManager: pemegang berikutnya diberi di task baru. */
function createLocks(): FakeLocks {
  let tail: Promise<unknown> = Promise.resolve()
  const names: Array<string> = []

  return {
    names,
    request(name: string, task: () => Promise<unknown>) {
      names.push(name)

      // setTimeout 0 = batas task (bukan jeda waktu): pesan BroadcastChannel
      // (microtask) tiba sebelum pemegang berikutnya jalan, seperti browser.
      const run = tail
        .then(() => new Promise((resolve) => setTimeout(resolve, 0)))
        .then(task)

      tail = run.catch(() => undefined)

      return run
    },
  }
}

type Tab = {
  auth: typeof AuthModule
  store: typeof AuthStoreModule
  query: typeof QueryModule
}

async function openTab(): Promise<Tab> {
  let tab!: Tab

  // Import dinamis disengaja: tiap tab butuh instans modul terpisah.
  await jest.isolateModulesAsync(async () => {
    tab = {
      auth: await import('#/lib/auth'),
      store: await import('#/lib/auth/store'),
      query: await import('#/lib/query'),
    }
  })

  return tab
}

describe('lib/auth lintas tab', () => {
  let refreshCalls = 0
  let locks: FakeLocks

  function serveRefresh(tab: Tab) {
    tab.auth.authHttp.defaults.adapter = async (config) => {
      if (config.url === '/auth/logout') return ok(config, null, 204)

      refreshCalls++

      return ok(config, { data: makeSession(`access-${refreshCalls}`) })
    }
  }

  beforeEach(() => {
    refreshCalls = 0
    channels.clear()
    locks = createLocks()
    Object.assign(globalThis, { BroadcastChannel: FakeBroadcastChannel })
    Object.defineProperty(navigator, 'locks', {
      configurable: true,
      value: locks,
    })
  })

  afterEach(async () => {
    Reflect.deleteProperty(globalThis, 'BroadcastChannel')
    Reflect.deleteProperty(navigator, 'locks')
    await closeDb()
    await deleteDB(DB_NAME)
  })

  it('refresh serentak di dua tab hanya memanggil API sekali', async () => {
    const tabA = await openTab()
    const tabB = await openTab()
    serveRefresh(tabA)
    serveRefresh(tabB)

    const results = await Promise.all([
      tabA.auth.refreshSession(),
      tabB.auth.refreshSession(),
    ])

    expect(results).toEqual(['authenticated', 'authenticated'])
    // Tab B mendapat lock setelah tab A selesai, melihat sesi baru dari
    // BroadcastChannel, dan tidak me-rotasi cookie lagi.
    expect(refreshCalls).toBe(1)
    expect(locks.names).toEqual([
      tabA.auth.AUTH_LOCK_NAME,
      tabA.auth.AUTH_LOCK_NAME,
    ])
    expect(tabB.store.authStore.getState()).toMatchObject({
      accessToken: 'access-1',
      status: 'authenticated',
    })
    expect(tabB.store.authStore.getState().expiresAt).toBe(
      tabA.store.authStore.getState().expiresAt,
    )
  })

  it('refresh berikutnya tanpa perubahan dari tab lain tetap memanggil API', async () => {
    const tabA = await openTab()
    serveRefresh(tabA)

    await tabA.auth.refreshSession()
    await tabA.auth.refreshSession()

    expect(refreshCalls).toBe(2)
  })

  it('keluar di satu tab mengosongkan sesi dan cache tab lain', async () => {
    const tabA = await openTab()
    const tabB = await openTab()
    serveRefresh(tabA)
    serveRefresh(tabB)

    await tabA.auth.refreshSession()
    tabB.query.getQueryClient().setQueryData(['x'], 1)

    await tabA.auth.signOutAction()
    // Biarkan microtask pengiriman pesan kanal selesai.
    await Promise.resolve()

    expect(tabB.store.authStore.getState()).toMatchObject({
      accessToken: null,
      user: null,
      status: 'anonymous',
    })
    expect(tabB.query.getQueryClient().getQueryCache().getAll()).toHaveLength(0)

    // Refresh tab B yang antre di belakang login tab A memakai hasil login
    // itu (lewat kanal), bukan API.
    tabA.auth.authHttp.defaults.adapter = async (config) =>
      ok(config, { data: makeSession('login-lagi') })

    const login = tabA.auth.loginAction({ identifier: 'budi', password: 'x' })
    const pending = tabB.auth.refreshSession()

    await expect(login).resolves.toMatchObject({ ok: true })
    await expect(pending).resolves.toBe('authenticated')
    expect(refreshCalls).toBe(1)
    expect(tabB.store.authStore.getState().accessToken).toBe('login-lagi')
  })

  it('perubahan profil di satu tab dibagikan tanpa memutar versi sesi', async () => {
    const tabA = await openTab()
    const tabB = await openTab()
    serveRefresh(tabA)
    serveRefresh(tabB)

    await tabA.auth.refreshSession()
    await tabB.auth.refreshSession()
    refreshCalls = 0

    await tabA.auth.updateSessionUser({
      ...makeSession('x').user,
      name: 'Nama Baru',
    })
    await Promise.resolve()

    expect(tabB.store.authStore.getState().user?.name).toBe('Nama Baru')

    // Pesan profil bukan sesi baru: refresh tab B tetap memanggil API.
    await tabB.auth.refreshSession()
    expect(refreshCalls).toBe(1)
  })

  it('login serentak dua pengguna berbeda: bergiliran, pemilik DB = pemegang lock terakhir, semua tab ikut', async () => {
    const account: AccountDto = {
      id: 'acc-x',
      name: 'Dompet X',
      type: 'cash',
      icon: 'wallet',
      openingBalance: 1,
      balance: 1,
      archivedAt: null,
      createdAt: '2026-12-21T03:00:00.000Z',
      updatedAt: '2026-12-21T03:00:00.000Z',
    }

    // Perangkat masih menyimpan data pengguna x.
    await ensureOwner('user-x')
    await put('accounts', account)

    const tabA = await openTab()
    const tabB = await openTab()
    const order: Array<string> = []

    for (const [tab, userId] of [
      [tabA, 'user-x2'],
      [tabB, 'user-y'],
    ] as const) {
      tab.auth.authHttp.defaults.adapter = async (config) => {
        order.push(`post:${userId}`)

        return ok(config, { data: makeSession(`t-${userId}`, { id: userId }) })
      }
    }

    const results = await Promise.all([
      tabA.auth.loginAction({ identifier: 'x2', password: 'p' }),
      tabB.auth.loginAction({ identifier: 'y', password: 'p' }),
    ])
    // Biarkan microtask pengiriman pesan kanal selesai.
    await Promise.resolve()
    await Promise.resolve()

    expect(results.map((result) => result.ok)).toEqual([true, true])
    expect(locks.names).toEqual([
      tabA.auth.AUTH_LOCK_NAME,
      tabA.auth.AUTH_LOCK_NAME,
    ])
    // Giliran terakhir (tab B, user-y) menjadi pemilik dan datanya bersih.
    expect(order).toEqual(['post:user-x2', 'post:user-y'])
    expect(await kvGet<string>(OWNER_KEY)).toBe('user-y')
    expect(await getAll('accounts')).toEqual([])
    expect((await getCachedSessionUser())?.id).toBe('user-y')
    // Tab yang kalah tidak membiarkan sesi memori pengguna lain: ikut user-y.
    expect(tabA.store.authStore.getState().user?.id).toBe('user-y')
    expect(tabB.store.authStore.getState().user?.id).toBe('user-y')
  })

  it('tanpa BroadcastChannel tetap berjalan', async () => {
    Reflect.deleteProperty(globalThis, 'BroadcastChannel')
    const tabA = await openTab()
    serveRefresh(tabA)

    await expect(tabA.auth.refreshSession()).resolves.toBe('authenticated')
  })
})
