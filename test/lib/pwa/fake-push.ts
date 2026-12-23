// Peramban palsu untuk Web Push: Notification, PushManager, dan
// serviceWorker. jsdom tidak menyediakan ketiganya.

/** Kunci publik VAPID (base64url) untuk tes: byte 1..8 dan kebalikannya. */
export const VAPID_KEY = 'AQIDBAUGBwg'
export const OTHER_VAPID_KEY = 'CAcGBQQDAgE'

export function keyBytes(base64url: string): Uint8Array {
  return new Uint8Array(Buffer.from(base64url, 'base64url'))
}

export type FakePushOptions = {
  /** `Notification.permission` awal. */
  permission?: NotificationPermission
  /** Jawaban pengguna pada dialog izin. */
  answer?: NotificationPermission
  /** `missing`: `serviceWorker.ready` tidak pernah selesai. */
  serviceWorker?: 'ready' | 'missing'
  /** Langganan yang sudah ada di peramban. */
  existing?: { endpoint: string; key: string } | null
}

export class FakeSubscription {
  readonly options: {
    userVisibleOnly: boolean
    applicationServerKey: ArrayBuffer | null
  }

  readonly unsubscribe = jest.fn(() => {
    if (this.browser.subscription === this) this.browser.subscription = null

    return Promise.resolve(true)
  })

  constructor(
    readonly endpoint: string,
    key: Uint8Array,
    private readonly browser: FakeBrowser,
  ) {
    this.options = {
      userVisibleOnly: true,
      applicationServerKey: new Uint8Array(key).buffer,
    }
  }

  toJSON() {
    return {
      endpoint: this.endpoint,
      expirationTime: null,
      keys: { p256dh: `p256dh-${this.endpoint}`, auth: 'auth-secret' },
    }
  }
}

export type FakeBrowser = {
  permission: NotificationPermission
  subscription: FakeSubscription | null
  requestPermission: jest.Mock<Promise<NotificationPermission>, []>
  subscribe: jest.Mock<
    Promise<FakeSubscription>,
    [{ userVisibleOnly: boolean; applicationServerKey: Uint8Array }]
  >
  getRegistration: jest.Mock
}

let counter = 0

/** Endpoint FCM yang unik per pemanggilan. */
export function nextEndpoint() {
  counter += 1

  return `https://fcm.googleapis.com/fcm/send/device-${counter}`
}

export function installFakePush({
  permission = 'default',
  answer = 'granted',
  serviceWorker = 'ready',
  existing = null,
}: FakePushOptions = {}): FakeBrowser {
  const browser: FakeBrowser = {
    permission,
    subscription: null,
    requestPermission: jest.fn(() => {
      browser.permission = answer

      return Promise.resolve(answer)
    }),
    subscribe: jest.fn(({ applicationServerKey }) => {
      const subscription = new FakeSubscription(
        nextEndpoint(),
        applicationServerKey,
        browser,
      )

      browser.subscription = subscription

      return Promise.resolve(subscription)
    }),
    getRegistration: jest.fn(),
  }

  if (existing) {
    browser.subscription = new FakeSubscription(
      existing.endpoint,
      keyBytes(existing.key),
      browser,
    )
  }

  const registration = {
    pushManager: {
      subscribe: browser.subscribe,
      getSubscription: () => Promise.resolve(browser.subscription),
    },
  }

  browser.getRegistration.mockImplementation(() =>
    Promise.resolve(serviceWorker === 'ready' ? registration : undefined),
  )

  define(navigator, 'serviceWorker', {
    ready:
      serviceWorker === 'ready'
        ? Promise.resolve(registration)
        : new Promise(() => undefined),
    getRegistration: browser.getRegistration,
  })
  define(window, 'PushManager', class PushManager {})
  define(window, 'Notification', {
    get permission() {
      return browser.permission
    },
    requestPermission: browser.requestPermission,
  })

  return browser
}

export function uninstallFakePush() {
  Reflect.deleteProperty(navigator, 'serviceWorker')
  Reflect.deleteProperty(window, 'PushManager')
  Reflect.deleteProperty(window, 'Notification')
}

/** iPhone (`iphone`), iPad yang menyamar sebagai Mac (`ipad-desktop`), atau Mac. */
export function setDevice(
  device: 'iphone' | 'ipad-desktop' | 'mac',
  { standalone = false }: { standalone?: boolean } = {},
) {
  const userAgent =
    device === 'iphone'
      ? 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1'
      : 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15'

  jest.spyOn(navigator, 'userAgent', 'get').mockReturnValue(userAgent)
  define(navigator, 'maxTouchPoints', device === 'ipad-desktop' ? 5 : 0)
  define(navigator, 'standalone', standalone)
}

export function resetDevice() {
  Reflect.deleteProperty(navigator, 'maxTouchPoints')
  Reflect.deleteProperty(navigator, 'standalone')
}

function define(target: object, key: string, value: unknown) {
  Object.defineProperty(target, key, {
    configurable: true,
    writable: true,
    value,
  })
}
