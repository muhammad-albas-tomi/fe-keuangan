import { act } from '@testing-library/react'

import { authStore, defaultInitState } from '#/lib/auth/store'
import {
  isPendingTimezoneDue,
  watchPendingTimezone,
} from '#/lib/profile/pending-timezone'

import { makeSession, makeUser } from '../auth/fixtures'

const mockFetchProfile = jest.fn()

jest.mock('#/lib/profile/api', () => ({
  ...jest.requireActual<object>('#/lib/profile/api'),
  fetchProfile: () => mockFetchProfile(),
}))

// 22 Des 23:59 WIB / 23 Des 00:00 WIB.
const BEFORE_MIDNIGHT_WIB = new Date('2026-12-22T16:59:00.000Z')
const MIDNIGHT_WIB = new Date('2026-12-22T17:00:00.000Z')

const PENDING = {
  pendingTimezone: { timezone: 'Asia/Makassar', effectiveOn: '2026-12-23' },
}

let visibility: DocumentVisibilityState = 'visible'
let stop: (() => void) | undefined

function setVisibility(next: DocumentVisibilityState) {
  visibility = next
  document.dispatchEvent(new Event('visibilitychange'))
}

/** Menunggu fetch dan `updateSessionUser` yang dipicu tanpa di-await. */
async function settle() {
  await act(async () => {
    await jest.runOnlyPendingTimersAsync()
  })
}

beforeEach(() => {
  mockFetchProfile.mockReset()
  mockFetchProfile.mockResolvedValue(
    makeUser({ timezone: 'Asia/Makassar', pendingTimezone: null }),
  )
  visibility = 'visible'
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    get: () => visibility,
  })
  authStore.setState(defaultInitState)
})

afterEach(() => {
  stop?.()
  stop = undefined
  Reflect.deleteProperty(document, 'visibilityState')
  jest.restoreAllMocks()
  jest.useRealTimers()
})

describe('isPendingTimezoneDue', () => {
  it('hari ini dihitung di zona sesi: jatuh tempo tepat tengah malam lokal', () => {
    const user = makeUser(PENDING)

    expect(isPendingTimezoneDue(user, BEFORE_MIDNIGHT_WIB)).toBe(false)
    expect(isPendingTimezoneDue(user, MIDNIGHT_WIB)).toBe(true)
    // Di UTC tanggalnya masih 22 Des: belum jatuh tempo.
    expect(
      isPendingTimezoneDue({ ...user, timezone: 'UTC' }, MIDNIGHT_WIB),
    ).toBe(false)
  })

  it('tanpa pending atau tanpa pengguna: tidak jatuh tempo', () => {
    expect(isPendingTimezoneDue(makeUser(), MIDNIGHT_WIB)).toBe(false)
    expect(
      isPendingTimezoneDue(makeUser({ pendingTimezone: null }), MIDNIGHT_WIB),
    ).toBe(false)
    expect(isPendingTimezoneDue(null, MIDNIGHT_WIB)).toBe(false)
  })
})

describe('watchPendingTimezone', () => {
  it('tab kembali terlihat setelah effectiveOn: /me diambil dan zona sesi berpindah', async () => {
    jest.useFakeTimers({ now: BEFORE_MIDNIGHT_WIB })
    authStore.getState().setSession(makeSession('a', PENDING))
    stop = watchPendingTimezone()
    await settle()
    expect(mockFetchProfile).not.toHaveBeenCalled()

    setVisibility('hidden')
    jest.setSystemTime(MIDNIGHT_WIB)
    setVisibility('visible')
    await settle()

    expect(mockFetchProfile).toHaveBeenCalledTimes(1)
    expect(authStore.getState().user).toMatchObject({
      timezone: 'Asia/Makassar',
      pendingTimezone: null,
    })

    // Pending sudah hilang: terlihat lagi tidak memuat ulang.
    setVisibility('hidden')
    setVisibility('visible')
    await settle()
    expect(mockFetchProfile).toHaveBeenCalledTimes(1)
  })

  it('aplikasi dibuka (sesi baru aktif) dengan pending jatuh tempo: memuat ulang sekali', async () => {
    jest.useFakeTimers({ now: MIDNIGHT_WIB })
    stop = watchPendingTimezone()

    act(() => {
      authStore.getState().setSession(makeSession('a', PENDING))
    })
    // Token diputar ulang (status tetap authenticated): bukan pemicu.
    act(() => {
      authStore.getState().setSession(makeSession('b', PENDING))
    })
    await settle()

    expect(mockFetchProfile).toHaveBeenCalledTimes(1)
    expect(authStore.getState().user?.timezone).toBe('Asia/Makassar')
  })

  it('server belum menerapkan (pending tetap): sesi tidak diubah, tidak berulang sendiri', async () => {
    jest.useFakeTimers({ now: MIDNIGHT_WIB })
    mockFetchProfile.mockResolvedValue(makeUser(PENDING))
    authStore.getState().setSession(makeSession('a', PENDING))
    const before = authStore.getState().user

    stop = watchPendingTimezone()
    await settle()
    await act(async () => {
      await jest.advanceTimersByTimeAsync(60 * 60 * 1000)
    })

    expect(mockFetchProfile).toHaveBeenCalledTimes(1)
    expect(authStore.getState().user).toBe(before)
  })

  it('effectiveOn masih di depan: tidak memuat ulang', async () => {
    jest.useFakeTimers({ now: BEFORE_MIDNIGHT_WIB })
    authStore.getState().setSession(makeSession('a', PENDING))
    stop = watchPendingTimezone()

    setVisibility('hidden')
    setVisibility('visible')
    await settle()

    expect(mockFetchProfile).not.toHaveBeenCalled()
    expect(authStore.getState().user?.timezone).toBe('Asia/Jakarta')
  })

  it('offline (peramban atau sesi offline): tidak memuat ulang', async () => {
    jest.useFakeTimers({ now: MIDNIGHT_WIB })
    const onLine = jest.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)

    authStore.getState().setSession(makeSession('a', PENDING))
    stop = watchPendingTimezone()
    setVisibility('visible')
    await settle()
    expect(mockFetchProfile).not.toHaveBeenCalled()

    // Online lagi tetapi refresh gagal: sesi berstatus offline, tanpa token.
    onLine.mockReturnValue(true)
    act(() => {
      authStore.getState().markOffline()
    })
    setVisibility('visible')
    await settle()

    expect(mockFetchProfile).not.toHaveBeenCalled()
  })

  it('pelepas menghentikan pemicu visibilitas', async () => {
    jest.useFakeTimers({ now: MIDNIGHT_WIB })
    mockFetchProfile.mockResolvedValue(makeUser(PENDING))
    stop = watchPendingTimezone()
    stop()
    authStore.setState({
      ...defaultInitState,
      status: 'authenticated',
      user: makeUser(PENDING),
    })

    setVisibility('visible')
    await settle()

    expect(mockFetchProfile).not.toHaveBeenCalled()
  })
})
