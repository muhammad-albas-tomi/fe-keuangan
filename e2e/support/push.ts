import { createECDH, randomBytes } from 'node:crypto'

import type { BrowserContext, CDPSession, Page } from '@playwright/test'

import type { PushPayload } from '#/types/api/notifications'

import { sql } from './db.ts'
import { API_URL, WEB_URL } from './env.ts'
import { expect } from './test.ts'
import type { FlowWorker } from './worker.ts'

const STORAGE_KEY = 'qa-push'

type FakeState = {
  permission: NotificationPermission
  /** Berapa kali aplikasi meminta izin. */
  asked: number
  subscription: { endpoint: string; key: number[] } | null
}

/** Dijalankan di halaman sebelum kode aplikasi. */
function installFakePush({
  storageKey,
  answer,
  keys,
}: {
  storageKey: string
  answer: NotificationPermission
  keys: { p256dh: string; auth: string }
}) {
  const read = (): FakeState =>
    JSON.parse(
      localStorage.getItem(storageKey) ??
        '{"permission":"default","asked":0,"subscription":null}',
    )
  const write = (patch: Partial<FakeState>) =>
    localStorage.setItem(storageKey, JSON.stringify({ ...read(), ...patch }))

  const toSubscription = ({
    endpoint,
    key,
  }: NonNullable<FakeState['subscription']>) => ({
    endpoint,
    expirationTime: null,
    options: {
      userVisibleOnly: true,
      applicationServerKey: new Uint8Array(key).buffer,
    },
    toJSON: () => ({ endpoint, expirationTime: null, keys }),
    unsubscribe: async () => {
      write({ subscription: null })
      await (
        window as unknown as { qaPushRevoked: (e: string) => Promise<void> }
      ).qaPushRevoked(endpoint)

      return true
    },
  })

  Object.defineProperty(Notification, 'permission', {
    configurable: true,
    get: () => read().permission,
  })
  Notification.requestPermission = async () => {
    write({ asked: read().asked + 1, permission: answer })

    return answer
  }
  Object.assign(PushManager.prototype, {
    getSubscription: async () => {
      const { subscription } = read()

      return subscription ? toSubscription(subscription) : null
    },
    subscribe: async (options: PushSubscriptionOptionsInit) => {
      if (read().permission !== 'granted') {
        throw new DOMException('Izin belum diberikan', 'NotAllowedError')
      }

      const subscription = {
        endpoint: `https://fcm.googleapis.com/fcm/send/qa-${crypto.randomUUID()}`,
        key: [...new Uint8Array(options.applicationServerKey as ArrayBuffer)],
      }

      write({ subscription })

      return toSubscription(subscription)
    },
  })
}

const PUSH_API = new RegExp(
  `^${API_URL}/(push/config|me/push-subscriptions|me/notifications/test)$`,
)

/**
 * Peramban palsu untuk Web Push: `PushManager`, izin notifikasi, dan server
 * push (`worker`). Chromium headless tidak bisa berlangganan push sungguhan.
 * Service worker, penangan push, dan tampilan notifikasinya asli.
 */
export class PushDevice {
  private readonly page: Page
  private cdp: Promise<{ session: CDPSession; registrationId: string }> | null =
    null

  private constructor(page: Page) {
    this.page = page
  }

  static async install(
    context: BrowserContext,
    page: Page,
    worker: FlowWorker,
    { answer = 'granted' }: { answer?: NotificationPermission } = {},
  ) {
    const ecdh = createECDH('prime256v1')

    ecdh.generateKeys()

    // Izin asli peramban: dibutuhkan service worker untuk menampilkan notifikasi.
    await context.grantPermissions(['notifications'], { origin: WEB_URL })
    await context.exposeFunction('qaPushRevoked', (endpoint: string) =>
      worker.markGone(endpoint),
    )
    await context.addInitScript(installFakePush, {
      storageKey: STORAGE_KEY,
      answer,
      keys: {
        p256dh: ecdh.getPublicKey('base64url'),
        auth: randomBytes(16).toString('base64url'),
      },
    })
    await routePushApi(context, worker)

    return new PushDevice(page)
  }

  private async state(): Promise<FakeState | null> {
    return this.page.evaluate(
      (key) => JSON.parse(localStorage.getItem(key) ?? 'null'),
      STORAGE_KEY,
    )
  }

  /** Berapa kali aplikasi memunculkan permintaan izin. */
  async permissionRequests() {
    return (await this.state())?.asked ?? 0
  }

  /** Endpoint langganan peramban sekarang, atau `null`. */
  async endpoint() {
    return (await this.state())?.subscription?.endpoint ?? null
  }

  /** Buka Profil → Notifikasi, aktifkan, kembalikan endpoint yang terdaftar. */
  async activate() {
    await openNotifications(this.page)
    await this.page.getByRole('button', { name: 'Aktifkan notifikasi' }).click()
    await expect(
      this.page.getByText('Notifikasi aktif di perangkat ini.'),
    ).toBeVisible()

    const endpoint = await this.endpoint()

    if (!endpoint) throw new Error('Peramban tidak berlangganan')

    return endpoint
  }

  private connect() {
    this.cdp ??= (async () => {
      const session = await this.page.context().newCDPSession(this.page)
      const registered = new Promise<string>((resolve) => {
        session.on('ServiceWorker.workerRegistrationUpdated', (event) => {
          const found = event.registrations.find(
            ({ scopeURL, isDeleted }) =>
              scopeURL === `${WEB_URL}/` && !isDeleted,
          )

          if (found) resolve(found.registrationId)
        })
      })

      await this.page.evaluate(
        async () => void (await navigator.serviceWorker.ready),
      )
      await session.send('ServiceWorker.enable')

      return { session, registrationId: await registered }
    })()

    return this.cdp
  }

  /** Serahkan muatan dari server push palsu ke service worker asli (CDP). */
  async receive(payload: PushPayload) {
    const { session, registrationId } = await this.connect()

    await session.send('ServiceWorker.deliverPushMessage', {
      origin: WEB_URL,
      registrationId,
      data: JSON.stringify(payload),
    })
    await expect
      .poll(() => this.notifications())
      .toContainEqual({
        title: payload.title,
        body: payload.body,
        tag: payload.tag,
      })
  }

  /** Notifikasi yang sedang ditampilkan service worker. */
  notifications() {
    return this.page.evaluate(async () => {
      const registration = await navigator.serviceWorker.ready

      return (await registration.getNotifications()).map(
        ({ title, body, tag }) => ({ title, body, tag }),
      )
    })
  }

  /**
   * Ketuk satu-satunya notifikasi. CDP tidak bisa mengetuk, jadi peristiwa
   * `notificationclick` dikirim di dalam service worker asli; `focus()`
   * dipalsukan karena hanya boleh dipanggil dari ketukan sungguhan.
   */
  async tapNotification() {
    const worker = this.page
      .context()
      .serviceWorkers()
      .find((candidate) => candidate.url() === `${WEB_URL}/sw.js`)

    if (!worker) throw new Error('Service worker tidak berjalan')

    await worker.evaluate(async () => {
      // Tipe `lib.webworker` tidak dimuat di proyek ini.
      const scope = globalThis as unknown as {
        registration: ServiceWorkerRegistration
        WindowClient: { prototype: object }
        NotificationEvent: new (
          type: string,
          init: { notification: Notification },
        ) => Event
        dispatchEvent: (event: Event) => boolean
      }
      const [notification] = await scope.registration.getNotifications()
      const event = new scope.NotificationEvent('notificationclick', {
        notification,
      })
      const work: Promise<unknown>[] = []

      Object.defineProperty(scope.WindowClient.prototype, 'focus', {
        configurable: true,
        value: async function focus(this: unknown) {
          return this
        },
      })
      // Peristiwa buatan skrip tidak boleh memakai `waitUntil` bawaan.
      Object.defineProperty(event, 'waitUntil', {
        value: (promise: Promise<unknown>) => work.push(promise),
      })
      scope.dispatchEvent(event)
      await Promise.all(work)
    })
  }
}

/**
 * Endpoint push dilayani instans BE milik `worker` (kode dan DB sama, kunci
 * VAPID sekali pakai, pengirim palsu). API :3101 memakai VAPID dari `.env` BE
 * dan akan menghubungi layanan push sungguhan.
 */
export async function routePushApi(
  context: BrowserContext,
  worker: FlowWorker,
) {
  await context.route(PUSH_API, (route) => {
    const { pathname } = new URL(route.request().url())

    return route.continue({ url: `${worker.origin}${pathname}` })
  })
}

/** Endpoint yang terdaftar di server untuk `userId`. */
export async function registeredEndpoints(userId: string) {
  const rows = await sql<{ endpoint: string }>(
    `SELECT "endpoint" FROM "push_subscriptions"
     WHERE "userId" = $1 ORDER BY "createdAt"`,
    [userId],
  )

  return rows.map(({ endpoint }) => endpoint)
}

/** Profil → Notifikasi lewat navigasi, bukan URL langsung. */
export async function openNotifications(page: Page) {
  await page.getByRole('link', { name: 'Profil' }).click()
  await page
    .getByRole('navigation', { name: 'Kelola data' })
    .getByRole('link', { name: /^Notifikasi/ })
    .click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Notifikasi')
}
