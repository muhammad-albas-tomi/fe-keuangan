import { getDb } from '#/lib/db/database'
import { kvGet, kvSet } from '#/lib/db/stores'

import { lockStore } from './store'

// D-19: PIN 6 digit, diverifikasi lokal. Hash PBKDF2-SHA256 (WebCrypto) dan
// salt disimpan di IndexedDB `kv`. PIN sendiri tidak pernah disimpan.
export const PIN_LENGTH = 6
// Setelah sekian kali salah berturut-turut wajib masuk ulang online (D-19).
export const MAX_PIN_ATTEMPTS = 5
export const PIN_KV_KEY = 'lock.pin'
export const PIN_ITERATIONS = 210_000

const SALT_BYTES = 16
const HASH_BITS = 256
const PIN_LOCK_NAME = 'batas-harian:pin'
const PIN_PATTERN = new RegExp(`^[0-9]{${PIN_LENGTH}}$`)

export interface PinRecord {
  /** Keluaran PBKDF2 256-bit, base64. */
  hash: string
  /** Salt acak 16 byte, base64. */
  salt: string
  /** Iterasi saat PIN dibuat; dibaca ulang saat verifikasi. */
  iterations: number
  /** Salah berturut-turut sejak verifikasi benar terakhir. */
  failedAttempts: number
}

export interface PinStatus {
  configured: boolean
  failedAttempts: number
  /** `true` bila sudah mencapai `MAX_PIN_ATTEMPTS`: verifikasi ditolak. */
  locked: boolean
}

export type VerifyPinResult =
  | { ok: true }
  | {
      ok: false
      reason: 'wrong'
      failedAttempts: number
      remainingAttempts: number
    }
  // Batas salah tercapai; wajib `resetFailures()` setelah masuk ulang online.
  | { ok: false; reason: 'locked' }
  | { ok: false; reason: 'missing' }

export function isValidPin(pin: string) {
  return PIN_PATTERN.test(pin)
}

/** WebCrypto hanya ada di konteks aman (HTTPS atau localhost). */
export function isPinSupported() {
  const webCrypto = globalThis.crypto as Crypto | undefined

  return webCrypto?.subtle !== undefined
}

function toBase64(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes))
}

function fromBase64(text: string) {
  return Uint8Array.from(atob(text), (char) => char.charCodeAt(0))
}

async function derive(
  pin: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number,
) {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(pin),
    'PBKDF2',
    false,
    ['deriveBits'],
  )
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    key,
    HASH_BITS,
  )

  return new Uint8Array(bits)
}

// Waktu tidak bergantung pada posisi byte pertama yang berbeda.
function timingSafeEqual(a: Uint8Array, b: Uint8Array) {
  if (a.length !== b.length) return false

  let diff = 0

  for (let index = 0; index < a.length; index += 1) {
    diff |= a[index] ^ b[index]
  }

  return diff === 0
}

function isPinRecord(value: unknown): value is PinRecord {
  if (typeof value !== 'object' || value === null) return false

  const record = value as Record<string, unknown>

  return (
    typeof record.hash === 'string' &&
    typeof record.salt === 'string' &&
    typeof record.iterations === 'number' &&
    Number.isSafeInteger(record.iterations) &&
    record.iterations > 0 &&
    typeof record.failedAttempts === 'number' &&
    Number.isSafeInteger(record.failedAttempts) &&
    record.failedAttempts >= 0
  )
}

async function readRecord() {
  const value = await kvGet<unknown>(PIN_KV_KEY)

  return isPinRecord(value) ? value : undefined
}

/**
 * Baca-ubah-tulis rekaman PIN dalam SATU transaksi `readwrite` pada `kv`.
 * IndexedDB menjalankan transaksi tulis pada store yang sama satu per satu,
 * jadi tidak ada lost update antar pemanggil serentak, di tab yang sama
 * maupun lintas tab, tanpa bergantung pada Web Locks.
 */
async function updateRecord<T>(
  update: (record: PinRecord | undefined) => {
    next?: PinRecord
    result: T
  },
): Promise<T> {
  const db = await getDb()
  const tx = db.transaction('kv', 'readwrite')
  const value: unknown = await tx.store.get(PIN_KV_KEY)
  const { next, result } = update(isPinRecord(value) ? value : undefined)

  if (next) await tx.store.put(next, PIN_KV_KEY)

  await tx.done

  return result
}

// Atomisitas hitungan dijamin `updateRecord`. Web Lock hanya menyerialkan
// derivasi PBKDF2 yang mahal (lintas tab) bila tersedia.
async function withPinLock<T>(task: () => Promise<T>): Promise<T> {
  if ('locks' in navigator) {
    return navigator.locks.request(PIN_LOCK_NAME, task)
  }

  return task()
}

export async function getPinStatus(): Promise<PinStatus> {
  const record = await readRecord()

  return {
    configured: record !== undefined,
    failedAttempts: record?.failedAttempts ?? 0,
    locked: (record?.failedAttempts ?? 0) >= MAX_PIN_ATTEMPTS,
  }
}

/** Menyimpan PIN baru dengan salt baru dan menimpa PIN lama bila ada. */
export async function setPin(pin: string) {
  if (!isValidPin(pin)) {
    throw new Error(`PIN harus ${PIN_LENGTH} digit angka.`)
  }

  await withPinLock(async () => {
    const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES))
    const hash = await derive(pin, salt, PIN_ITERATIONS)
    const record: PinRecord = {
      hash: toBase64(hash),
      salt: toBase64(salt),
      iterations: PIN_ITERATIONS,
      failedAttempts: 0,
    }

    await kvSet(PIN_KV_KEY, record)
  })

  // Gerbang kunci tahu PIN sudah ada tanpa menunggu navigasi berikutnya.
  lockStore.getState().setPinConfigured(true)
}

/**
 * Memeriksa PIN. Hitungan salah dinaikkan dan disimpan **sebelum** derivasi,
 * sehingga menutup tab di tengah pemeriksaan tidak menghindari hitungan.
 * Verifikasi benar mengembalikan hitungan ke 0.
 */
export function verifyPin(pin: string): Promise<VerifyPinResult> {
  return withPinLock(async () => {
    // Hitungan dinaikkan dan disimpan atomik sebelum derivasi.
    const claim = await updateRecord<
      | { kind: 'claimed'; record: PinRecord; failedAttempts: number }
      | { kind: 'missing' | 'locked' }
    >((record) => {
      if (!record) return { result: { kind: 'missing' } }

      if (record.failedAttempts >= MAX_PIN_ATTEMPTS) {
        return { result: { kind: 'locked' } }
      }

      const failedAttempts = record.failedAttempts + 1

      return {
        next: { ...record, failedAttempts },
        result: { kind: 'claimed', record, failedAttempts },
      }
    })

    if (claim.kind !== 'claimed') return { ok: false, reason: claim.kind }

    const { record, failedAttempts } = claim
    const derived = await derive(
      pin,
      fromBase64(record.salt),
      record.iterations,
    )

    if (!timingSafeEqual(derived, fromBase64(record.hash))) {
      return {
        ok: false,
        reason: 'wrong',
        failedAttempts,
        remainingAttempts: MAX_PIN_ATTEMPTS - failedAttempts,
      }
    }

    // Reset hanya bila PIN yang sama masih tersimpan (bukan diganti setPin).
    await updateRecord((current) => ({
      next:
        current?.hash === record.hash && current.salt === record.salt
          ? { ...current, failedAttempts: 0 }
          : undefined,
      result: undefined,
    }))

    return { ok: true }
  })
}

/** Mengembalikan hitungan salah ke 0, mis. setelah masuk ulang online. */
export function resetFailures() {
  return updateRecord((record) => ({
    next:
      record && record.failedAttempts !== 0
        ? { ...record, failedAttempts: 0 }
        : undefined,
    result: undefined,
  }))
}
