import axios from 'axios'

import { env } from '#/config/env'
import {
  cacheSessionUser,
  ensureOwner,
  getCachedSessionUser,
  wipeLocalData,
} from '#/lib/db/owner'
import { ApiError } from '#/lib/errors/api-error'
import { getMessageByCode } from '#/lib/errors/map'
import type { AuthSessionDto } from '#/types/api/auth'
import type { UserDto } from '#/types/api/user'
import type { Response } from '#/types/response'

import { authStore } from './store'
import type { SessionStatus } from './store'

/**
 * Klien khusus `/auth/*` (D-18). `withCredentials` wajib agar browser mengirim
 * dan menyimpan cookie refresh HttpOnly (`Path=/api/v1/auth`). Sengaja tanpa
 * interceptor: 401 dari endpoint auth tidak boleh memicu refresh berantai.
 */
export const authHttp = axios.create({
  baseURL: env.API_URL,
  withCredentials: true,
})

/** Nama Web Lock yang menyerialkan refresh dan logout antar-tab. */
export const AUTH_LOCK_NAME = 'batas-harian:auth-refresh'

/** Kanal antar-tab (memori, same-origin) untuk membagikan hasil sesi. */
export const AUTH_CHANNEL_NAME = 'batas-harian:auth'

export const NETWORK_ERROR_MESSAGE =
  'Tidak dapat terhubung ke server. Periksa koneksi internet lalu coba lagi.'

export const LOCAL_DATA_ERROR_MESSAGE =
  'Penyimpanan di perangkat tidak bisa dibuka, sehingga sesi tidak dimulai. Muat ulang aplikasi lalu coba lagi.'

/** IndexedDB gagal diikat ke pemilik sesi; sesi tidak boleh dipasang. */
class LocalDataError extends Error {}

export type RegisterInput = {
  email: string
  username: string
  password: string
  name: string
}

/** `identifier` berisi email atau username (D-25). */
export type LoginInput = { identifier: string; password: string }

export type ActionResult<TData> =
  { ok: true; data: TData } | { ok: false; message: string; error: ApiError }

export type RefreshResult = Exclude<SessionStatus, 'unknown'>

type SessionResponse = Response<AuthSessionDto>

export type AuthBroadcast =
  | { type: 'session'; session: AuthSessionDto; issuedAt: number }
  | { type: 'user'; user: UserDto }
  | { type: 'signed-out' }

/**
 * Naik setiap kali tab lain mengubah sesi. `refreshSession` membandingkannya
 * sebelum dan sesudah mendapat lock: jika berubah, hasil tab lain dipakai dan
 * API tidak dipanggil lagi (cookie tidak dirotasi dua kali).
 */
let remoteSessionVersion = 0

const BroadcastChannelCtor = (globalThis as Partial<typeof globalThis>)
  .BroadcastChannel
const authChannel = BroadcastChannelCtor
  ? new BroadcastChannelCtor(AUTH_CHANNEL_NAME)
  : null

authChannel?.addEventListener(
  'message',
  (event: MessageEvent<AuthBroadcast>) => {
    // Perubahan profil tidak memutar token, jadi tidak mengubah versi sesi.
    if (event.data.type === 'user') {
      authStore.getState().updateUser(event.data.user)

      return
    }

    remoteSessionVersion++

    if (event.data.type === 'session') {
      authStore.getState().setSession(event.data.session, event.data.issuedAt)
    } else {
      authStore.getState().clear('anonymous')
    }
  },
)

type ActionFailure = { ok: false; message: string; error: ApiError }

/** Kegagalan yang tidak datang dari respons API (mis. penyimpanan lokal). */
function localFailure(message: string): ActionFailure {
  return {
    ok: false,
    message,
    error: new ApiError({
      type: 'local_error',
      errors: [{ attr: null, detail: message, code: null }],
      timestamp: new Date().toISOString(),
    }),
  }
}

function toFailure(error: unknown): ActionFailure {
  if (error instanceof LocalDataError) {
    return localFailure(LOCAL_DATA_ERROR_MESSAGE)
  }

  if (!axios.isAxiosError(error)) throw error

  const apiError = ApiError.fromAxiosError(error)
  const message = apiError.isNetworkError()
    ? NETWORK_ERROR_MESSAGE
    : apiError.getAllLocalizedMessages(' ')

  return { ok: false, message, error: apiError }
}

/**
 * Menjalankan `task` di bawah Web Lock lintas tab. Tanpa lock, dua tab bisa
 * mengirim cookie refresh yang sama bersamaan dan API membacanya sebagai
 * reuse (`refreshTokenReused`) lalu mencabut seluruh sesi.
 */
function withAuthLock<T>(task: () => Promise<T>): Promise<T> {
  const locks = (navigator as Partial<Navigator>).locks

  return locks ? locks.request(AUTH_LOCK_NAME, task) : task()
}

/**
 * Respons sesi auth (login/daftar/refresh) tidak memuat `pendingTimezone`;
 * hanya `/me` yang memuatnya (D-06). Nilai yang sudah diketahui dari profil
 * pengguna yang sama (`known`) dipertahankan agar catatan "berlaku mulai" dan
 * muat ulang zona waktu tidak hilang setiap kali token diputar. Pending yang
 * zonanya sudah sama dengan zona efektif berarti sudah diterapkan server.
 */
function withKnownPendingTimezone(
  user: UserDto,
  known: UserDto | null | undefined,
): UserDto {
  if (user.pendingTimezone !== undefined || known?.id !== user.id) return user

  const pending = known.pendingTimezone

  if (pending === undefined) return user

  return {
    ...user,
    pendingTimezone:
      pending && pending.timezone !== user.timezone ? pending : null,
  }
}

/** Kesamaan nilai (bukan referensi) untuk data JSON; key yang hilang = `undefined`. */
function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true

  if (
    typeof a !== 'object' ||
    typeof b !== 'object' ||
    a === null ||
    b === null ||
    Array.isArray(a) !== Array.isArray(b)
  ) {
    return false
  }

  const left = a as Record<string, unknown>
  const right = b as Record<string, unknown>
  const keys = new Set([...Object.keys(left), ...Object.keys(right)])

  for (const key of keys) {
    if (!sameValue(left[key], right[key])) return false
  }

  return true
}

/**
 * Mengikat data lokal ke pemilik sesi (`ensureOwner`: IndexedDB milik
 * pengguna lain dikosongkan), memasang sesi hasil login/daftar/refresh ke
 * store di memori, lalu membagikannya ke tab lain lewat BroadcastChannel
 * (tidak dipersist). Pengikatan dilakukan lebih dulu: bila gagal, sesi tidak
 * dipasang. Cache query dikosongkan otomatis bila pengguna berganti
 * (`#/lib/query`).
 */
export async function establishSession(
  received: AuthSessionDto,
): Promise<void> {
  let session = received

  try {
    await ensureOwner(received.user.id)

    // Buka aplikasi: store masih kosong, `pendingTimezone` hanya ada di cache.
    const inMemory = authStore.getState().user
    const known =
      inMemory?.id === received.user.id
        ? inMemory
        : await getCachedSessionUser().catch(() => undefined)

    session = {
      ...received,
      user: withKnownPendingTimezone(received.user, known),
    }
    await cacheSessionUser(session.user)
  } catch (cause) {
    throw new LocalDataError('Gagal mengikat data lokal ke pemilik sesi', {
      cause,
    })
  }

  const issuedAt = Date.now()

  authStore.getState().setSession(session, issuedAt)

  authChannel?.postMessage({
    type: 'session',
    session,
    issuedAt,
  } satisfies AuthBroadcast)
}

async function startSession(
  path: '/auth/register' | '/auth/login',
  body: RegisterInput | LoginInput,
): Promise<ActionResult<UserDto>> {
  try {
    // Satu lock dengan refresh/logout: `establishSession` memutasi IndexedDB
    // (`ensureOwner`), jadi dua tab yang masuk sebagai pengguna berbeda harus
    // bergiliran. Tab yang terakhir memegang lock menjadi pemilik DB dan
    // sesinya disiarkan ke tab lain (tab lain tidak memegang sesi pengguna
    // yang datanya sudah dikosongkan). Tidak ada pemanggilan lock bersarang
    // di dalam blok ini.
    return await withAuthLock(async (): Promise<ActionResult<UserDto>> => {
      const response = await authHttp.post<SessionResponse>(path, body)

      await establishSession(response.data.data)

      return { ok: true, data: response.data.data.user }
    })
  } catch (error) {
    return toFailure(error)
  }
}

export function registerAction(input: RegisterInput) {
  return startSession('/auth/register', input)
}

export function loginAction(input: LoginInput) {
  return startSession('/auth/login', input)
}

async function performRefresh(
  versionBeforeLock: number,
): Promise<RefreshResult> {
  // Cek ulang setelah lock didapat: tab lain mungkin sudah me-refresh (atau
  // keluar) selagi tab ini menunggu. Memanggil API lagi hanya membuang rotasi.
  const { status } = authStore.getState()

  if (
    remoteSessionVersion !== versionBeforeLock &&
    (status === 'authenticated' || status === 'anonymous')
  ) {
    return status
  }

  try {
    const response = await authHttp.post<SessionResponse>('/auth/refresh')

    await establishSession(response.data.data)

    return 'authenticated'
  } catch (error) {
    if (!axios.isAxiosError(error)) throw error

    // Jaringan putus atau server bermasalah: sesi belum tentu tidak valid.
    if (!error.response || error.response.status >= 500) {
      authStore.getState().markOffline()

      return 'offline'
    }

    // 401 refreshTokenInvalid/Reused atau 403 originNotAllowed.
    authStore.getState().clear('anonymous')

    return 'anonymous'
  }
}

let inflightRefresh: Promise<RefreshResult> | null = null

/**
 * `POST /auth/refresh` memakai cookie HttpOnly. Single-flight di dalam tab
 * (pemanggil bersamaan berbagi satu promise) dan lintas tab lewat
 * `navigator.locks`.
 */
export function refreshSession(): Promise<RefreshResult> {
  if (!inflightRefresh) {
    const versionBeforeLock = remoteSessionVersion

    inflightRefresh = withAuthLock(() =>
      performRefresh(versionBeforeLock),
    ).finally(() => {
      inflightRefresh = null
    })
  }

  return inflightRefresh
}

/**
 * Menyimpan profil terbaru (hasil `PATCH`/`GET /me`) ke sesi aktif, cache
 * offline, dan tab lain. Diabaikan bila bukan pengguna sesi atau nilainya
 * sama (dibandingkan per nilai, termasuk `pendingTimezone`), sehingga respons
 * `/me` yang tidak berubah tidak menulis store, menyiarkan, atau menulis cache.
 */
export async function updateSessionUser(received: UserDto): Promise<void> {
  const current = authStore.getState().user

  if (!current || current.id !== received.id) return

  const user = withKnownPendingTimezone(received, current)

  if (sameValue(current, user)) return

  authStore.getState().updateUser(user)
  authChannel?.postMessage({ type: 'user', user } satisfies AuthBroadcast)

  // Cache hanya untuk buka offline; ditulis ulang saat sesi dibuat berikutnya.
  await cacheSessionUser(user).catch(() => undefined)
}

/**
 * Mengosongkan IndexedDB pengguna sesi. Kegagalan tidak boleh menahan keluar:
 * `ensureOwner` pada masuk berikutnya tetap mengosongkan data pengguna lain.
 */
async function clearLocalData(): Promise<void> {
  await wipeLocalData().catch(() => undefined)
}

/**
 * `POST /auth/logout`, kosongkan sesi di memori (cache query ikut kosong),
 * lalu hapus data lokal (IndexedDB: cache, antrean, profil; A-10). Sesi lokal
 * tetap dikosongkan walau request gagal (offline); cookie akan kedaluwarsa
 * sendiri.
 */
export async function signOutAction(): Promise<void> {
  // Refresh yang sedang berjalan bisa memasang sesi lagi setelah logout.
  if (inflightRefresh) await inflightRefresh

  try {
    await withAuthLock(() => authHttp.post('/auth/logout'))
  } catch {
    // Diabaikan: keluar lokal tidak boleh gagal karena jaringan.
  } finally {
    authStore.getState().clear('anonymous')
    authChannel?.postMessage({ type: 'signed-out' } satisfies AuthBroadcast)
  }

  await clearLocalData()
}

/** Access token valid, atau satu kali refresh bila hampir/sudah kedaluwarsa. */
async function ensureFreshSession(): Promise<RefreshResult> {
  const { accessToken, expiresAt } = authStore.getState()

  if (accessToken && expiresAt !== null && expiresAt - Date.now() > 30_000) {
    return 'authenticated'
  }

  return refreshSession()
}

/**
 * `DELETE /me` (D-20): konfirmasi sandi, server menghapus semua data pengguna
 * dan cookie refresh. Memakai `authHttp` (bukan `api`) karena: (1) cookie
 * hanya dihapus peramban bila request ber-`withCredentials`, dan (2) 401
 * `reauthFailed` (sandi salah) tidak boleh dianggap token kedaluwarsa oleh
 * interceptor lalu dikirim ulang (menggandakan percobaan sandi). Token
 * kedaluwarsa ditangani di sini: refresh lalu coba sekali lagi.
 * Sukses: sesi di memori dan data lokal dibersihkan.
 */
export async function deleteAccountAction(
  password: string,
): Promise<ActionResult<void>> {
  const status = await ensureFreshSession()

  if (status !== 'authenticated') {
    return localFailure(
      status === 'offline'
        ? NETWORK_ERROR_MESSAGE
        : getMessageByCode('refreshTokenInvalid'),
    )
  }

  for (let attempt = 0; ; attempt++) {
    try {
      await authHttp.delete('/me', {
        data: { password },
        headers: {
          Authorization: `Bearer ${authStore.getState().accessToken}`,
        },
      })

      break
    } catch (error) {
      const failure = toFailure(error)
      const tokenRejected =
        failure.error.status === 401 &&
        !failure.error.hasErrorCode('reauthFailed')

      if (
        attempt > 0 ||
        !tokenRejected ||
        (await refreshSession()) !== 'authenticated'
      ) {
        return failure
      }
    }
  }

  authStore.getState().clear('anonymous')
  authChannel?.postMessage({ type: 'signed-out' } satisfies AuthBroadcast)
  await clearLocalData()

  return { ok: true, data: undefined }
}
