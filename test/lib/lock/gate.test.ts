import '../db/structured-clone'
import 'fake-indexeddb/auto'

import { deleteDB } from 'idb'

import { closeDb } from '#/lib/db/database'
import { DB_NAME } from '#/lib/db/schema'
import { kvSet } from '#/lib/db/stores'
import { lockIfPinSet, syncPinStatus } from '#/lib/lock/gate'
import { PIN_KV_KEY, getPinStatus } from '#/lib/lock/pin'
import type * as PinModule from '#/lib/lock/pin'
import type { PinRecord } from '#/lib/lock/pin'
import { defaultLockState, lockStore, selectCovered } from '#/lib/lock/store'

jest.mock('#/lib/lock/pin', () => {
  const actual = jest.requireActual<typeof PinModule>('#/lib/lock/pin')

  return { ...actual, getPinStatus: jest.fn(actual.getPinStatus) }
})

// Isi hash tidak diperiksa di sini; cukup rekaman yang bentuknya sah.
const record: PinRecord = {
  hash: 'aGFzaA==',
  salt: 'c2FsdA==',
  iterations: 1,
  failedAttempts: 0,
}

beforeEach(() => {
  lockStore.setState(defaultLockState)
})

afterEach(async () => {
  jest.mocked(getPinStatus).mockClear()
  await closeDb()
  await deleteDB(DB_NAME)
})

describe('selectCovered', () => {
  it.each([
    [true, null, true],
    [true, true, true],
    [true, false, false],
    [false, true, false],
    [false, null, false],
  ])(
    'locked=%s pinConfigured=%s → menutup=%s',
    (locked, pinConfigured, expected) => {
      expect(
        selectCovered({ ...lockStore.getState(), locked, pinConfigured }),
      ).toBe(expected)
    },
  )
})

describe('syncPinStatus', () => {
  it('ada PIN: dicatat, keadaan terkunci cold start dibiarkan', async () => {
    await kvSet(PIN_KV_KEY, record)

    await expect(syncPinStatus()).resolves.toMatchObject({ configured: true })

    expect(lockStore.getState()).toMatchObject({
      locked: true,
      pinConfigured: true,
    })
  })

  it('ada PIN dan sudah dibuka: navigasi tidak mengunci lagi', async () => {
    await kvSet(PIN_KV_KEY, record)
    lockStore.getState().unlock()

    await syncPinStatus()

    expect(lockStore.getState().locked).toBe(false)
  })

  it('tanpa PIN: gerbang dibuka karena tidak ada yang dikunci', async () => {
    await syncPinStatus()

    expect(lockStore.getState()).toMatchObject({
      locked: false,
      pinConfigured: false,
    })
  })
})

describe('lockIfPinSet', () => {
  it('PIN sudah diketahui ada: mengunci sinkron tanpa membaca penyimpanan', async () => {
    lockStore.setState({ locked: false, pinConfigured: true })

    const pending = lockIfPinSet()

    expect(lockStore.getState().locked).toBe(true)
    await pending
    expect(getPinStatus).not.toHaveBeenCalled()
  })

  it('belum diketahui: membaca PIN lalu mengunci', async () => {
    await kvSet(PIN_KV_KEY, record)
    lockStore.setState({ locked: false, pinConfigured: null })

    await lockIfPinSet()

    expect(lockStore.getState()).toMatchObject({
      locked: true,
      pinConfigured: true,
    })
  })

  it('belum ada PIN: tidak mengunci', async () => {
    lockStore.setState({ locked: false, pinConfigured: null })

    await lockIfPinSet()

    expect(lockStore.getState()).toMatchObject({
      locked: false,
      pinConfigured: false,
    })
  })

  it('PIN tidak terbaca: gagal tertutup (terkunci)', async () => {
    lockStore.setState({ locked: false, pinConfigured: false })
    jest.mocked(getPinStatus).mockRejectedValueOnce(new Error('idb rusak'))

    await lockIfPinSet()

    expect(lockStore.getState()).toMatchObject({
      locked: true,
      pinConfigured: true,
    })
  })
})
