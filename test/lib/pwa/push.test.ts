import '../db/structured-clone'
import 'fake-indexeddb/auto'
import { deleteDB } from 'idb'

import { closeDb } from '#/lib/db/database'
import { ensureOwner } from '#/lib/db/owner'
import { DB_NAME, PUSH_ENDPOINT_KEY } from '#/lib/db/schema'
import { kvGet, kvSet } from '#/lib/db/stores'
import {
  registerPushSubscription,
  unregisterPushSubscription,
} from '#/lib/notifications/api'
import {
  PushSetupError,
  SERVICE_WORKER_TIMEOUT_MS,
  SESSION_END_SERVER_TIMEOUT_MS,
  disablePush,
  enablePush,
  forgetPushSubscription,
  getPushState,
  reconcilePushOwner,
  refreshPushState,
  releasePushOnAccountDeleted,
  releasePushOnSignOut,
} from '#/lib/pwa/push'

import {
  OTHER_VAPID_KEY,
  VAPID_KEY,
  installFakePush,
  keyBytes,
  nextEndpoint,
  resetDevice,
  setDevice,
  uninstallFakePush,
} from './fake-push'

jest.mock('#/lib/notifications/api', () => ({
  registerPushSubscription: jest.fn(),
  unregisterPushSubscription: jest.fn(),
}))

const register = jest.mocked(registerPushSubscription)
const unregister = jest.mocked(unregisterPushSubscription)

const USER_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const USER_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'

async function rejected(promise: Promise<unknown>) {
  try {
    await promise
  } catch (error) {
    return error
  }

  throw new Error('promise tidak gagal')
}

describe('lib/pwa/push', () => {
  beforeEach(async () => {
    jest.clearAllMocks()
    register.mockResolvedValue({
      id: 'sub-1',
      endpoint: 'x',
      userAgent: null,
      createdAt: '2026-12-23T03:00:00.000Z',
    })
    unregister.mockResolvedValue(undefined)
    await ensureOwner(USER_A)
  })

  afterEach(async () => {
    jest.useRealTimers()
    jest.restoreAllMocks()
    uninstallFakePush()
    resetDevice()
    await closeDb()
    await deleteDB(DB_NAME)
  })

  describe('aktifkan', () => {
    it('izin diminta langsung, berlangganan, mendaftar ke server, lalu aktif', async () => {
      const browser = installFakePush()
      const longAgent = ` ${'x'.repeat(300)} `

      jest.spyOn(navigator, 'userAgent', 'get').mockReturnValue(longAgent)

      const pending = enablePush(VAPID_KEY)

      // Masih di dalam gestur klik: belum ada await sebelum dialog izin.
      expect(browser.requestPermission).toHaveBeenCalledTimes(1)

      await pending

      expect(browser.subscribe).toHaveBeenCalledWith({
        userVisibleOnly: true,
        applicationServerKey: keyBytes(VAPID_KEY),
      })

      const endpoint = browser.subscription?.endpoint

      expect(register).toHaveBeenCalledWith({
        endpoint,
        keys: { p256dh: `p256dh-${endpoint}`, auth: 'auth-secret' },
        userAgent: 'x'.repeat(255),
      })
      await expect(kvGet(PUSH_ENDPOINT_KEY)).resolves.toBe(endpoint)
      expect(getPushState()).toBe('active')
    })

    it('izin sudah diberikan: tidak menampilkan dialog lagi', async () => {
      const browser = installFakePush({ permission: 'granted' })

      await enablePush(VAPID_KEY)

      expect(browser.requestPermission).not.toHaveBeenCalled()
      expect(getPushState()).toBe('active')
    })

    it('izin ditolak: tidak berlangganan, tidak mendaftar, keadaan diblokir', async () => {
      const browser = installFakePush({ answer: 'denied' })

      const error = await rejected(enablePush(VAPID_KEY))

      expect(error).toBeInstanceOf(PushSetupError)
      expect((error as PushSetupError).reason).toBe('denied')
      expect(browser.subscribe).not.toHaveBeenCalled()
      expect(register).not.toHaveBeenCalled()

      await refreshPushState()

      expect(getPushState()).toBe('denied')
    })

    it('dialog izin ditutup tanpa jawaban: alasan dismissed', async () => {
      installFakePush({ answer: 'default' })

      const error = await rejected(enablePush(VAPID_KEY))

      expect((error as PushSetupError).reason).toBe('dismissed')
    })

    it('server gagal: langganan peramban dicabut lagi dan tidak tampak aktif', async () => {
      const browser = installFakePush()
      const failure = new Error('503')

      register.mockRejectedValue(failure)

      await expect(enablePush(VAPID_KEY)).rejects.toBe(failure)

      expect(browser.subscribe).toHaveBeenCalledTimes(1)
      expect(browser.subscription).toBeNull()
      await expect(kvGet(PUSH_ENDPOINT_KEY)).resolves.toBeUndefined()
      expect(getPushState()).toBe('inactive')
    })

    it('kunci server berganti: langganan lama dicabut lalu dibuat ulang', async () => {
      const old = { endpoint: nextEndpoint(), key: OTHER_VAPID_KEY }
      const browser = installFakePush({ permission: 'granted', existing: old })
      const oldSubscription = browser.subscription

      await enablePush(VAPID_KEY)

      expect(oldSubscription?.unsubscribe).toHaveBeenCalledTimes(1)
      expect(browser.subscribe).toHaveBeenCalledTimes(1)
      expect(browser.subscription?.endpoint).not.toBe(old.endpoint)
      expect(register.mock.calls[0][0].endpoint).toBe(
        browser.subscription?.endpoint,
      )
    })

    it('langganan dengan kunci yang sama dipakai ulang', async () => {
      const existing = { endpoint: nextEndpoint(), key: VAPID_KEY }
      const browser = installFakePush({ permission: 'granted', existing })

      await enablePush(VAPID_KEY)

      expect(browser.subscribe).not.toHaveBeenCalled()
      expect(register.mock.calls[0][0].endpoint).toBe(existing.endpoint)
      expect(getPushState()).toBe('active')
    })

    it('service worker tidak ada: berhenti setelah batas waktu, tidak menggantung', async () => {
      jest.useFakeTimers()
      const browser = installFakePush({ serviceWorker: 'missing' })

      const result = rejected(enablePush(VAPID_KEY))

      await jest.advanceTimersByTimeAsync(SERVICE_WORKER_TIMEOUT_MS)

      const error = await result

      expect((error as PushSetupError).reason).toBe('no-service-worker')
      expect(browser.subscribe).not.toHaveBeenCalled()
      expect(getPushState()).toBe('no-service-worker')
    })
  })

  describe('keadaan perangkat', () => {
    it('service worker tidak ada: pemeriksaan selesai dengan keadaan sendiri', async () => {
      jest.useFakeTimers()
      installFakePush({ serviceWorker: 'missing' })

      const done = refreshPushState()

      await jest.advanceTimersByTimeAsync(SERVICE_WORKER_TIMEOUT_MS)
      await done

      expect(getPushState()).toBe('no-service-worker')
    })

    it('iPhone di Safari biasa: perlu dipasang (walau Push API tidak ada)', async () => {
      setDevice('iphone')

      await refreshPushState()

      expect(getPushState()).toBe('ios-install')
    })

    it('iPadOS yang menyamar sebagai Mac dengan layar sentuh: perlu dipasang', async () => {
      setDevice('ipad-desktop')
      installFakePush()

      await refreshPushState()

      expect(getPushState()).toBe('ios-install')
    })

    it('iPhone yang sudah dipasang dan Mac biasa memakai pemeriksaan normal', async () => {
      installFakePush()
      setDevice('iphone', { standalone: true })
      await refreshPushState()
      expect(getPushState()).toBe('inactive')

      setDevice('mac')
      await refreshPushState()
      expect(getPushState()).toBe('inactive')
    })

    it('peramban tanpa Push API: tidak didukung', async () => {
      await refreshPushState()

      expect(getPushState()).toBe('unsupported')
    })

    it('aktif hanya bila izin diberikan dan endpoint sama dengan milik akun', async () => {
      const existing = { endpoint: nextEndpoint(), key: VAPID_KEY }
      const browser = installFakePush({ permission: 'granted', existing })

      await refreshPushState()
      expect(getPushState()).toBe('inactive')

      await kvSet(PUSH_ENDPOINT_KEY, existing.endpoint)
      await refreshPushState()
      expect(getPushState()).toBe('active')

      browser.permission = 'default'
      await refreshPushState()
      expect(getPushState()).toBe('inactive')
    })
  })

  describe('penjaga akun', () => {
    it('langganan milik akun ini dibiarkan', async () => {
      const existing = { endpoint: nextEndpoint(), key: VAPID_KEY }
      const browser = installFakePush({ permission: 'granted', existing })
      const subscription = browser.subscription

      await kvSet(PUSH_ENDPOINT_KEY, existing.endpoint)
      await reconcilePushOwner()

      expect(subscription?.unsubscribe).not.toHaveBeenCalled()
      expect(getPushState()).toBe('active')
    })

    it('akun berganti: langganan akun lama dicabut di peramban', async () => {
      const existing = { endpoint: nextEndpoint(), key: VAPID_KEY }
      const browser = installFakePush({ permission: 'granted', existing })
      const subscription = browser.subscription

      await kvSet(PUSH_ENDPOINT_KEY, existing.endpoint)
      // Akun B masuk: IndexedDB (termasuk kv endpoint) dikosongkan.
      await ensureOwner(USER_B)
      await reconcilePushOwner()

      expect(subscription?.unsubscribe).toHaveBeenCalledTimes(1)
      expect(browser.subscription).toBeNull()
      expect(getPushState()).toBe('inactive')
    })

    it('endpoint di kv berbeda: langganan peramban dicabut', async () => {
      const browser = installFakePush({
        permission: 'granted',
        existing: { endpoint: nextEndpoint(), key: VAPID_KEY },
      })

      await kvSet(PUSH_ENDPOINT_KEY, nextEndpoint())
      await reconcilePushOwner()

      expect(browser.subscription).toBeNull()
    })

    it('kv gagal dibaca: tidak mencabut, keadaan belum diketahui', async () => {
      const browser = installFakePush({
        permission: 'granted',
        existing: { endpoint: nextEndpoint(), key: VAPID_KEY },
      })
      const subscription = browser.subscription
      const indexedDb = globalThis.indexedDB

      await closeDb()
      Reflect.deleteProperty(globalThis, 'indexedDB')

      try {
        await reconcilePushOwner()
      } finally {
        globalThis.indexedDB = indexedDb
      }

      expect(subscription?.unsubscribe).not.toHaveBeenCalled()
      expect(getPushState()).toBe('unknown')
    })
  })

  describe('matikan', () => {
    it('hapus di server lalu cabut di peramban', async () => {
      const browser = installFakePush({ permission: 'granted' })

      await enablePush(VAPID_KEY)

      const endpoint = browser.subscription?.endpoint

      await disablePush()

      expect(unregister).toHaveBeenCalledWith(endpoint)
      expect(browser.subscription).toBeNull()
      await expect(kvGet(PUSH_ENDPOINT_KEY)).resolves.toBeUndefined()
      expect(getPushState()).toBe('inactive')
    })

    it('server gagal: tetap dicabut di peramban', async () => {
      const browser = installFakePush({ permission: 'granted' })

      await enablePush(VAPID_KEY)
      unregister.mockRejectedValue(new Error('500'))

      await disablePush()

      expect(browser.subscription).toBeNull()
      expect(getPushState()).toBe('inactive')
    })

    it('server tidak mengenal perangkat (409): dilepas di peramban tanpa memanggil server', async () => {
      const browser = installFakePush({ permission: 'granted' })

      await enablePush(VAPID_KEY)
      await forgetPushSubscription()

      expect(unregister).not.toHaveBeenCalled()
      expect(browser.subscription).toBeNull()
      expect(getPushState()).toBe('inactive')
    })
  })

  describe('akhir sesi', () => {
    it('keluar: hapus di server lalu cabut di peramban', async () => {
      const browser = installFakePush({ permission: 'granted' })

      await enablePush(VAPID_KEY)

      const subscription = browser.subscription
      const endpoint = subscription?.endpoint

      await releasePushOnSignOut()

      expect(unregister).toHaveBeenCalledWith(endpoint)
      expect(unregister).toHaveBeenCalledTimes(1)
      expect(subscription?.unsubscribe).toHaveBeenCalledTimes(1)
      expect(unregister.mock.invocationCallOrder[0]).toBeLessThan(
        subscription?.unsubscribe.mock.invocationCallOrder[0] ?? 0,
      )
    })

    it('keluar saat server gagal: pencabutan di peramban tetap dicoba', async () => {
      const browser = installFakePush({ permission: 'granted' })

      await enablePush(VAPID_KEY)
      unregister.mockRejectedValue(new Error('500'))

      await expect(releasePushOnSignOut()).resolves.toBeUndefined()

      expect(browser.subscription).toBeNull()
    })

    it('keluar saat server lambat: selesai setelah batas waktu dan tetap mencabut', async () => {
      const browser = installFakePush({ permission: 'granted' })

      await enablePush(VAPID_KEY)
      jest.useFakeTimers()
      unregister.mockReturnValue(new Promise(() => undefined))

      let done = false
      const release = releasePushOnSignOut().then(() => {
        done = true
      })

      await jest.advanceTimersByTimeAsync(SESSION_END_SERVER_TIMEOUT_MS - 1)
      expect(done).toBe(false)

      await jest.advanceTimersByTimeAsync(1)
      await release

      expect(browser.subscription).toBeNull()
    })

    it('endpoint di kv tanpa langganan peramban tetap dihapus di server', async () => {
      installFakePush({ permission: 'granted' })
      await kvSet(PUSH_ENDPOINT_KEY, 'https://fcm.googleapis.com/fcm/send/lama')

      await releasePushOnSignOut()

      expect(unregister).toHaveBeenCalledWith(
        'https://fcm.googleapis.com/fcm/send/lama',
      )
    })

    it('peramban tanpa Push API: selesai tanpa memanggil server', async () => {
      await releasePushOnSignOut()

      expect(unregister).not.toHaveBeenCalled()
    })

    it('hapus akun: hanya dicabut di peramban', async () => {
      const browser = installFakePush({ permission: 'granted' })

      await enablePush(VAPID_KEY)
      await releasePushOnAccountDeleted()

      expect(unregister).not.toHaveBeenCalled()
      expect(browser.subscription).toBeNull()
    })
  })
})
