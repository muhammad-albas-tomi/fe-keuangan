import axios from 'axios'

import { env } from '#/config/env'
import { ApiError } from '#/lib/errors/api-error'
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
    remoteSessionVersion++

    if (event.data.type === 'session') {
      authStore.getState().setSession(event.data.session, event.data.issuedAt)
    } else {
      authStore.getState().clear('anonymous')
    }
  },
)

function toFailure(error: unknown): {
  ok: false
  message: string
  error: ApiError
} {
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
 * Memasang sesi hasil login/daftar/refresh ke store di memori, lalu
 * membagikannya ke tab lain lewat BroadcastChannel (tidak dipersist).
 * Cache query dikosongkan otomatis bila pengguna berganti (`#/lib/query`).
 */
export async function establishSession(session: AuthSessionDto): Promise<void> {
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
    const response = await authHttp.post<SessionResponse>(path, body)

    await establishSession(response.data.data)

    return { ok: true, data: response.data.data.user }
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
 * `POST /auth/logout` lalu kosongkan sesi lokal. Sesi lokal tetap dikosongkan
 * walau request gagal (offline); cookie akan kedaluwarsa sendiri.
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
}
