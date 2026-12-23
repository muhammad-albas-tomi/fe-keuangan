import { PUSH_ENDPOINT_KEY } from '#/lib/db/schema'
import { kvDelete, kvGet, kvSet } from '#/lib/db/stores'
import {
  registerPushSubscription,
  unregisterPushSubscription,
} from '#/lib/notifications/api'
import type { PushSubscriptionInput } from '#/types/api/notifications'

import { isPushSupported, needsIosInstall } from './platform'

/**
 * Keadaan Web Push di perangkat ini untuk akun sesi (F10-2, F10-4).
 * - `checking`: sedang diperiksa.
 * - `unknown`: tidak bisa dipastikan (penyimpanan perangkat gagal dibaca).
 * - `ios-install`: iOS/iPadOS di peramban biasa; harus dipasang dulu.
 * - `unsupported`: peramban tanpa Push API.
 * - `no-service-worker`: service worker tidak siap dalam batas waktu.
 * - `denied`: izin notifikasi diblokir di peramban.
 * - `inactive`: bisa diaktifkan, tetapi belum aktif untuk akun ini.
 * - `active`: izin diberikan, langganan peramban ada, dan endpoint-nya sama
 *   dengan yang didaftarkan akun ini (kv `PUSH_ENDPOINT_KEY`).
 */
export type PushDeviceState =
  | 'checking'
  | 'unknown'
  | 'ios-install'
  | 'unsupported'
  | 'no-service-worker'
  | 'denied'
  | 'inactive'
  | 'active'

export type PushSetupFailure =
  | 'denied'
  | 'dismissed'
  | 'no-service-worker'
  | 'subscribe-failed'
  | 'unsubscribe-failed'

/** Kegagalan di sisi peramban (bukan respons server). */
export class PushSetupError extends Error {
  readonly reason: PushSetupFailure

  constructor(reason: PushSetupFailure, options?: ErrorOptions) {
    super(`Web Push: ${reason}`, options)
    this.name = 'PushSetupError'
    this.reason = reason
  }
}

/** `navigator.serviceWorker.ready` tidak pernah selesai tanpa service worker. */
export const SERVICE_WORKER_TIMEOUT_MS = 5_000

/** Batas waktu pelepasan langganan saat keluar/hapus akun. */
export const SESSION_END_SERVER_TIMEOUT_MS = 2_500
export const SESSION_END_BROWSER_TIMEOUT_MS = 1_000

const USER_AGENT_MAX_LENGTH = 255

let state: PushDeviceState = 'checking'
const listeners = new Set<() => void>()
// Operasi langganan dijalankan bergiliran agar pemeriksaan, aktifkan,
// matikan, dan penjaga akun tidak saling menimpa keadaan.
let queue: Promise<unknown> = Promise.resolve()
let watchingLateWorker = false
// Kunci VAPID server terakhir yang diketahui (`null` = belum dimuat).
let serverKey: string | null = null

function setState(next: PushDeviceState) {
  if (next === state) return

  state = next
  listeners.forEach((listener) => listener())
}

function runExclusive<T>(task: () => Promise<T>): Promise<T> {
  const result = queue.then(task)

  queue = result.catch(() => undefined)

  return result
}

function withTimeout<T, TFallback>(
  promise: Promise<T>,
  ms: number,
  fallback: TFallback,
): Promise<T | TFallback> {
  let timer: ReturnType<typeof setTimeout> | undefined
  // Konstruktor Promise (bukan `withResolvers`): iOS 16.4 tetap didukung.
  const timeout = new Promise<TFallback>((resolve) => {
    timer = setTimeout(() => resolve(fallback), ms)
  })

  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
}

export function getPushState(): PushDeviceState {
  return state
}

/**
 * Pelanggan pertama memicu pemeriksaan ulang (izin bisa berubah di luar
 * aplikasi). Selama ada pelanggan, tab yang kembali terlihat juga memeriksa
 * ulang.
 */
export function subscribePushState(listener: () => void): () => void {
  if (listeners.size === 0) {
    state = 'checking'
    document.addEventListener('visibilitychange', onVisible)
    void refreshPushState()
  }

  listeners.add(listener)

  return () => {
    listeners.delete(listener)

    if (listeners.size === 0) {
      document.removeEventListener('visibilitychange', onVisible)
    }
  }
}

function onVisible() {
  if (document.visibilityState === 'visible') void refreshPushState()
}

/** Service worker aktif, atau `null` bila tidak siap dalam batas waktu. */
async function waitForRegistration(): Promise<ServiceWorkerRegistration | null> {
  const { ready } = navigator.serviceWorker
  const registration = await withTimeout(ready, SERVICE_WORKER_TIMEOUT_MS, null)

  // Pemasangan pertama bisa lebih lama dari batas waktu: periksa lagi begitu
  // service worker siap.
  if (!registration && !watchingLateWorker) {
    watchingLateWorker = true
    void ready.then(() => {
      watchingLateWorker = false
      void refreshPushState()
    })
  }

  return registration
}

/** Pendaftaran yang sudah ada langsung dipakai; selain itu tunggu `ready`. */
async function findRegistration(): Promise<ServiceWorkerRegistration | null> {
  return (
    (await navigator.serviceWorker.getRegistration()) ?? waitForRegistration()
  )
}

type Inspection = {
  state: PushDeviceState
  subscription: PushSubscription | null
  // Endpoint langganan peramban sama dengan yang didaftarkan akun ini.
  owned: boolean
}

async function inspect(): Promise<Inspection> {
  const only = (value: PushDeviceState): Inspection => ({
    state: value,
    subscription: null,
    owned: false,
  })

  if (needsIosInstall()) return only('ios-install')
  if (!isPushSupported()) return only('unsupported')
  if (Notification.permission === 'denied') return only('denied')

  try {
    const registration = await findRegistration()

    if (!registration) return only('no-service-worker')

    const [subscription, stored] = await Promise.all([
      registration.pushManager.getSubscription(),
      kvGet<string>(PUSH_ENDPOINT_KEY),
    ])
    const owned = subscription !== null && subscription.endpoint === stored
    // Kunci server berganti: langganan lama tidak bisa dikirimi lagi, jadi
    // tampil belum aktif dan "Aktifkan" membuatnya ulang.
    const keyMatches =
      serverKey === null ||
      sameKey(
        subscription?.options.applicationServerKey ?? null,
        decodeBase64Url(serverKey),
      )
    const active = owned && keyMatches && Notification.permission === 'granted'

    return { state: active ? 'active' : 'inactive', subscription, owned }
  } catch {
    return only('unknown')
  }
}

/** Kunci VAPID dari `GET /push/config`; berubah → periksa ulang. */
export function setPushServerKey(vapidPublicKey: string) {
  if (vapidPublicKey === serverKey) return

  serverKey = vapidPublicKey
  void refreshPushState()
}

/** Periksa ulang keadaan perangkat (tanpa mengubah langganan). */
export function refreshPushState(): Promise<void> {
  return runExclusive(async () => setState((await inspect()).state))
}

/**
 * Penjaga akun: langganan peramban yang bukan milik akun sesi (kv kosong atau
 * endpoint berbeda) dicabut, supaya notifikasi keuangan akun lain tidak
 * muncul di perangkat ini. Kv yang gagal dibaca tidak pernah mencabut.
 * Pemanggil menjamin sesi sudah siap (pemilik IndexedDB = pengguna sesi).
 */
export function reconcilePushOwner(): Promise<void> {
  return runExclusive(async () => {
    let result = await inspect()

    if (result.subscription && !result.owned) {
      await result.subscription.unsubscribe().catch(() => false)
      result = await inspect()
    }

    setState(result.state)
  })
}

function decodeBase64Url(value: string): Uint8Array<ArrayBuffer> {
  const base64 = value
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .padEnd(Math.ceil(value.length / 4) * 4, '=')
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)

  for (let index = 0; index < binary.length; index++) {
    bytes[index] = binary.charCodeAt(index)
  }

  return bytes
}

function sameKey(current: ArrayBuffer | null, expected: Uint8Array): boolean {
  if (!current) return false

  const bytes = new Uint8Array(current)

  return (
    bytes.length === expected.length &&
    bytes.every((byte, index) => byte === expected[index])
  )
}

async function subscribe(
  registration: ServiceWorkerRegistration,
  vapidPublicKey: string,
): Promise<PushSubscription> {
  try {
    const applicationServerKey = decodeBase64Url(vapidPublicKey)
    const current = await registration.pushManager.getSubscription()

    if (
      current &&
      sameKey(current.options.applicationServerKey, applicationServerKey)
    ) {
      return current
    }

    // Kunci server berganti: langganan lama tidak bisa dikirimi server lagi.
    await current?.unsubscribe()

    return await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey,
    })
  } catch (error) {
    throw new PushSetupError('subscribe-failed', { cause: error })
  }
}

function toSubscriptionInput(
  subscription: PushSubscription,
): PushSubscriptionInput {
  const { keys } = subscription.toJSON()

  if (!keys?.p256dh || !keys.auth) {
    throw new PushSetupError('subscribe-failed')
  }

  const userAgent = navigator.userAgent.trim().slice(0, USER_AGENT_MAX_LENGTH)

  return {
    endpoint: subscription.endpoint,
    keys: { p256dh: keys.p256dh, auth: keys.auth },
    userAgent: userAgent === '' ? null : userAgent,
  }
}

/**
 * Aktifkan Web Push untuk akun sesi. WAJIB dipanggil langsung dari gestur
 * klik: izin diminta sebelum `await` apa pun (Safari menolak permintaan izin
 * yang kehilangan gestur), jadi `vapidPublicKey` harus sudah dimuat.
 *
 * @throws PushSetupError untuk kegagalan peramban, `ApiError` dari server.
 */
export async function enablePush(vapidPublicKey: string): Promise<void> {
  const permission =
    Notification.permission === 'granted'
      ? 'granted'
      : await Notification.requestPermission()

  if (permission !== 'granted') {
    void refreshPushState()

    throw new PushSetupError(permission === 'denied' ? 'denied' : 'dismissed')
  }

  await runExclusive(async () => {
    serverKey = vapidPublicKey

    const registration = await waitForRegistration()

    if (!registration) {
      setState('no-service-worker')

      throw new PushSetupError('no-service-worker')
    }

    const subscription = await subscribe(registration, vapidPublicKey)

    try {
      const input = toSubscriptionInput(subscription)

      // Dicatat lebih dulu: bila halaman tertutup di tengah pendaftaran,
      // langganan ini tetap dikenali sebagai milik akun ini.
      await kvSet(PUSH_ENDPOINT_KEY, subscription.endpoint)
      await registerPushSubscription(input)
    } catch (error) {
      // Langganan yang tidak terdaftar di server dicabut lagi supaya
      // perangkat tidak tampak aktif.
      await Promise.allSettled([
        subscription.unsubscribe(),
        kvDelete(PUSH_ENDPOINT_KEY),
      ])
      setState('inactive')

      throw error
    }

    setState('active')
  })
}

async function release(server: boolean): Promise<void> {
  const registration = await findRegistration()
  const subscription = registration
    ? await registration.pushManager.getSubscription()
    : null

  if (subscription) {
    // Server boleh gagal: langganan yang sudah dicabut di peramban dibalas
    // 404/410 oleh layanan push, lalu server menghapusnya sendiri.
    if (server) {
      await unregisterPushSubscription(subscription.endpoint).catch(
        () => undefined,
      )
    }

    if (!(await subscription.unsubscribe())) {
      throw new PushSetupError('unsubscribe-failed')
    }
  }

  await kvDelete(PUSH_ENDPOINT_KEY)
  setState((await inspect()).state)
}

/** Matikan notifikasi di perangkat ini: hapus di server lalu cabut di peramban. */
export function disablePush(): Promise<void> {
  return runExclusive(() => release(true))
}

/**
 * Server tidak lagi mengenal langganan perangkat ini (409
 * `noPushSubscription`): lepas juga di peramban agar bisa diaktifkan ulang.
 */
export function forgetPushSubscription(): Promise<void> {
  return runExclusive(() => release(false))
}

async function currentSubscription(): Promise<PushSubscription | null> {
  const registration = await navigator.serviceWorker.getRegistration()

  return registration ? registration.pushManager.getSubscription() : null
}

/**
 * Akhir sesi: hapus langganan di server (bila `server`) lalu cabut di
 * peramban, masing-masing dengan batas waktu pendek. Tidak pernah gagal dan
 * tidak menunggu antrean: keluar akun tidak boleh tertahan. Pencabutan di
 * peramban tetap dicoba walau server gagal atau lambat.
 */
async function releaseForSessionEnd(server: boolean): Promise<void> {
  if (!isPushSupported()) return

  const subscription = await withTimeout(
    currentSubscription(),
    SESSION_END_BROWSER_TIMEOUT_MS,
    null,
  ).catch(() => null)

  if (server) {
    const stored = await withTimeout(
      kvGet<string>(PUSH_ENDPOINT_KEY),
      SESSION_END_BROWSER_TIMEOUT_MS,
      undefined,
    ).catch(() => undefined)
    const endpoints = new Set(
      [subscription?.endpoint, stored].filter(
        (endpoint): endpoint is string => typeof endpoint === 'string',
      ),
    )

    await withTimeout(
      Promise.allSettled(
        [...endpoints].map((endpoint) => unregisterPushSubscription(endpoint)),
      ),
      SESSION_END_SERVER_TIMEOUT_MS,
      undefined,
    )
  }

  if (subscription) {
    await withTimeout(
      subscription.unsubscribe(),
      SESSION_END_BROWSER_TIMEOUT_MS,
      false,
    ).catch(() => false)
  }
}

/** Sebelum keluar akun: perangkat ini berhenti menerima notifikasi akun itu. */
export function releasePushOnSignOut(): Promise<void> {
  return releaseForSessionEnd(true)
}

/** Setelah akun dihapus (langganan server ikut terhapus): cabut di peramban. */
export function releasePushOnAccountDeleted(): Promise<void> {
  return releaseForSessionEnd(false)
}
