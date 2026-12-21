import '../db/structured-clone'
import 'fake-indexeddb/auto'
import { pbkdf2Sync, webcrypto } from 'node:crypto'
import { TextEncoder } from 'node:util'

import { deleteDB } from 'idb'

import { closeDb } from '#/lib/db/database'
import { DB_NAME } from '#/lib/db/schema'
import { kvGet, kvSet } from '#/lib/db/stores'
import {
  MAX_PIN_ATTEMPTS,
  PIN_ITERATIONS,
  PIN_KV_KEY,
  getPinStatus,
  isPinSupported,
  isValidPin,
  resetFailures,
  setPin,
  verifyPin,
} from '#/lib/lock/pin'
import type { PinRecord } from '#/lib/lock/pin'

// jsdom tidak punya `crypto.subtle` dan `TextEncoder`; pakai milik Node.
Object.defineProperty(globalThis, 'crypto', {
  value: webcrypto,
  configurable: true,
})
Object.defineProperty(globalThis, 'TextEncoder', {
  value: TextEncoder,
  configurable: true,
})

const PIN = '135790'
const OTHER_PIN = '246801'

async function readRecord() {
  return (await kvGet<PinRecord>(PIN_KV_KEY))!
}

function fromBase64(text: string) {
  return Buffer.from(text, 'base64')
}

afterEach(async () => {
  jest.restoreAllMocks()
  await closeDb()
  await deleteDB(DB_NAME)
})

describe('setPin', () => {
  it('menyimpan hash PBKDF2-SHA256 210.000 iterasi dengan salt 16 byte', async () => {
    await setPin(PIN)

    const record = await readRecord()

    expect(Object.keys(record).sort()).toEqual([
      'failedAttempts',
      'hash',
      'iterations',
      'salt',
    ])
    expect(record.iterations).toBe(210_000)
    expect(record.iterations).toBe(PIN_ITERATIONS)
    expect(record.failedAttempts).toBe(0)
    expect(fromBase64(record.salt)).toHaveLength(16)
    // Cocok dengan implementasi independen, bukan sekadar bisa diverifikasi
    // balik oleh kode yang sama.
    expect(fromBase64(record.hash)).toEqual(
      pbkdf2Sync(PIN, fromBase64(record.salt), 210_000, 32, 'sha256'),
    )
  })

  it('memakai salt baru setiap kali, jadi PIN sama menghasilkan hash beda', async () => {
    await setPin(PIN)

    const first = await readRecord()

    await setPin(PIN)

    const second = await readRecord()

    expect(second.salt).not.toBe(first.salt)
    expect(second.hash).not.toBe(first.hash)
  })

  it('menolak PIN yang bukan 6 digit angka dan tidak menulis apa pun', async () => {
    for (const bad of ['', '12345', '1234567', '12345a', '12 345', '١٢٣٤٥٦']) {
      await expect(setPin(bad)).rejects.toThrow('6 digit')
    }

    expect(await kvGet(PIN_KV_KEY)).toBeUndefined()
  })

  it('PIN baru mengganti PIN lama dan mengembalikan hitungan salah ke 0', async () => {
    await setPin(PIN)
    await verifyPin(OTHER_PIN)
    await setPin(OTHER_PIN)

    expect((await readRecord()).failedAttempts).toBe(0)
    expect(await verifyPin(PIN)).toMatchObject({ ok: false, reason: 'wrong' })
    expect(await verifyPin(OTHER_PIN)).toEqual({ ok: true })
  })
})

describe('verifyPin', () => {
  it('menerima PIN benar dan menolak PIN salah', async () => {
    await setPin(PIN)

    expect(await verifyPin(PIN)).toEqual({ ok: true })
    expect(await verifyPin(OTHER_PIN)).toEqual({
      ok: false,
      reason: 'wrong',
      failedAttempts: 1,
      remainingAttempts: 4,
    })
  })

  it('menaikkan failedAttempts per salah dan mengembalikan ke 0 saat benar', async () => {
    await setPin(PIN)
    await verifyPin(OTHER_PIN)
    await verifyPin(OTHER_PIN)

    expect((await readRecord()).failedAttempts).toBe(2)

    await verifyPin(PIN)

    expect((await readRecord()).failedAttempts).toBe(0)
  })

  it('menolak PIN yang hanya beda satu digit', async () => {
    await setPin('123456')

    expect(await verifyPin('123457')).toMatchObject({ reason: 'wrong' })
  })

  it('terkunci setelah 5 salah: PIN benar pun ditolak tanpa derivasi', async () => {
    await setPin(PIN)

    for (let attempt = 1; attempt <= MAX_PIN_ATTEMPTS; attempt += 1) {
      expect(await verifyPin(OTHER_PIN)).toMatchObject({
        reason: 'wrong',
        failedAttempts: attempt,
        remainingAttempts: MAX_PIN_ATTEMPTS - attempt,
      })
    }

    const deriveBits = jest.spyOn(crypto.subtle, 'deriveBits')

    expect(await verifyPin(PIN)).toEqual({ ok: false, reason: 'locked' })
    expect(deriveBits).not.toHaveBeenCalled()
    expect(await getPinStatus()).toEqual({
      configured: true,
      failedAttempts: 5,
      locked: true,
    })
  })

  it('melaporkan missing bila PIN belum diatur', async () => {
    expect(await verifyPin(PIN)).toEqual({ ok: false, reason: 'missing' })
  })

  it('memakai jumlah iterasi yang tersimpan di rekaman', async () => {
    const salt = Buffer.alloc(16, 7)
    const record: PinRecord = {
      hash: pbkdf2Sync(PIN, salt, 1_000, 32, 'sha256').toString('base64'),
      salt: salt.toString('base64'),
      iterations: 1_000,
      failedAttempts: 0,
    }

    await kvSet(PIN_KV_KEY, record)

    expect(await verifyPin(PIN)).toEqual({ ok: true })
  })

  it('menyimpan hitungan salah sebelum derivasi selesai', async () => {
    await setPin(PIN)
    jest
      .spyOn(crypto.subtle, 'deriveBits')
      .mockRejectedValueOnce(new Error('tab ditutup'))

    await expect(verifyPin(PIN)).rejects.toThrow('tab ditutup')

    expect((await readRecord()).failedAttempts).toBe(1)
  })

  it('mengabaikan rekaman rusak seperti PIN belum diatur', async () => {
    await kvSet(PIN_KV_KEY, { hash: 'x', salt: 'y', iterations: 0 })

    expect(await verifyPin(PIN)).toEqual({ ok: false, reason: 'missing' })
    expect(await getPinStatus()).toEqual({
      configured: false,
      failedAttempts: 0,
      locked: false,
    })
  })

  it('percobaan salah serentak tanpa Web Locks tidak kehilangan hitungan', async () => {
    await setPin(PIN)

    expect('locks' in navigator).toBe(false)

    const results = await Promise.all(
      Array.from({ length: 3 }, () => verifyPin(OTHER_PIN)),
    )

    expect(
      results
        .map((result) =>
          'failedAttempts' in result ? result.failedAttempts : 0,
        )
        .sort(),
    ).toEqual([1, 2, 3])
    expect((await readRecord()).failedAttempts).toBe(3)
  })

  it('percobaan serentak melebihi batas: tepat 5 dihitung, sisanya locked', async () => {
    await setPin(PIN)

    const deriveBits = jest.spyOn(crypto.subtle, 'deriveBits')
    const results = await Promise.all(
      Array.from({ length: 8 }, () => verifyPin(OTHER_PIN)),
    )

    expect(
      results.filter(
        (result) => result.ok === false && result.reason === 'wrong',
      ),
    ).toHaveLength(5)
    expect(
      results.filter(
        (result) => result.ok === false && result.reason === 'locked',
      ),
    ).toHaveLength(3)
    expect(deriveBits).toHaveBeenCalledTimes(5)
    expect((await readRecord()).failedAttempts).toBe(5)
  })

  it('PIN benar serentak dengan yang salah tidak menyisakan hitungan basi', async () => {
    await setPin(PIN)

    const results = await Promise.all([
      verifyPin(OTHER_PIN),
      verifyPin(PIN),
      verifyPin(OTHER_PIN),
    ])

    expect(results[1]).toEqual({ ok: true })
    // Hitungan akhir hanya berisi salah yang terjadi setelah reset; tidak
    // pernah melebihi jumlah percobaan salah.
    expect((await readRecord()).failedAttempts).toBeLessThanOrEqual(2)
  })

  it('verifikasi benar tidak mereset bila PIN diganti selama derivasi', async () => {
    await setPin(PIN)

    const original = await readRecord()
    const realDerive = crypto.subtle.deriveBits.bind(crypto.subtle)

    jest
      .spyOn(crypto.subtle, 'deriveBits')
      .mockImplementationOnce(async (...args) => {
        // Saat derivasi berjalan, PIN diganti dan satu percobaan salah tercatat.
        await setPin(OTHER_PIN)
        await kvSet(PIN_KV_KEY, {
          ...(await readRecord()),
          failedAttempts: 2,
        })

        return realDerive(...args)
      })

    expect(await verifyPin(PIN)).toEqual({ ok: true })

    const record = await readRecord()

    expect(record.hash).not.toBe(original.hash)
    expect(record.failedAttempts).toBe(2)
  })

  it('menyerialkan percobaan lewat Web Locks agar hitungan tidak hilang', async () => {
    await setPin(PIN)

    let tail: Promise<unknown> = Promise.resolve()
    const request = jest.fn(
      (_name: string, task: () => Promise<unknown>): Promise<unknown> => {
        const run = tail.then(task)

        tail = run.catch(() => undefined)

        return run
      },
    )

    Object.defineProperty(navigator, 'locks', {
      value: { request },
      configurable: true,
    })

    try {
      const results = await Promise.all([
        verifyPin(OTHER_PIN),
        verifyPin(OTHER_PIN),
        verifyPin(OTHER_PIN),
      ])

      expect(request).toHaveBeenCalledWith(
        'batas-harian:pin',
        expect.any(Function),
      )
      expect(
        results.map((result) =>
          'failedAttempts' in result ? result.failedAttempts : 0,
        ),
      ).toEqual([1, 2, 3])
      expect((await readRecord()).failedAttempts).toBe(3)
    } finally {
      Reflect.deleteProperty(navigator, 'locks')
    }
  })
})

describe('resetFailures', () => {
  it('membuka kembali PIN yang terkunci', async () => {
    await setPin(PIN)

    for (let attempt = 0; attempt < MAX_PIN_ATTEMPTS; attempt += 1) {
      await verifyPin(OTHER_PIN)
    }

    await resetFailures()

    expect(await getPinStatus()).toEqual({
      configured: true,
      failedAttempts: 0,
      locked: false,
    })
    expect(await verifyPin(PIN)).toEqual({ ok: true })
  })

  it('tidak membuat rekaman bila PIN belum diatur', async () => {
    await resetFailures()

    expect(await kvGet(PIN_KV_KEY)).toBeUndefined()
  })
})

describe('isValidPin / isPinSupported', () => {
  it('hanya menerima tepat 6 digit angka', () => {
    expect(isValidPin('000000')).toBe(true)
    expect(isValidPin('12345')).toBe(false)
    expect(isValidPin('1234567')).toBe(false)
    expect(isValidPin('12345x')).toBe(false)
    expect(isValidPin('123456\n')).toBe(false)
  })

  it('mendeteksi WebCrypto yang tidak tersedia (konteks tidak aman)', () => {
    expect(isPinSupported()).toBe(true)

    Object.defineProperty(globalThis, 'crypto', {
      value: {},
      configurable: true,
    })

    try {
      expect(isPinSupported()).toBe(false)
    } finally {
      Object.defineProperty(globalThis, 'crypto', {
        value: webcrypto,
        configurable: true,
      })
    }
  })
})
