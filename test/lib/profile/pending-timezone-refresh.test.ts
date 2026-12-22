import { authStore, defaultInitState } from '#/lib/auth/store'
import { refreshDuePendingTimezone } from '#/lib/profile/pending-timezone'

import { makeSession, makeUser } from '../auth/fixtures'

const mockFetchProfile = jest.fn()

jest.mock('#/lib/profile/api', () => ({
  ...jest.requireActual<object>('#/lib/profile/api'),
  fetchProfile: () => mockFetchProfile(),
}))

// 23 Des 00:00 WIB: pending `effectiveOn: 2026-12-23` sudah jatuh tempo.
const MIDNIGHT_WIB = new Date('2026-12-22T17:00:00.000Z')
const PENDING = {
  pendingTimezone: { timezone: 'Asia/Makassar', effectiveOn: '2026-12-23' },
}
const APPLIED = makeUser({ timezone: 'Asia/Makassar', pendingTimezone: null })

beforeEach(() => {
  jest.useFakeTimers({ now: MIDNIGHT_WIB })
  mockFetchProfile.mockReset()
  authStore.setState(defaultInitState)
  authStore.getState().setSession(makeSession('a', PENDING))
})

afterEach(() => {
  jest.useRealTimers()
})

describe('refreshDuePendingTimezone', () => {
  it('pemicu bersamaan berbagi satu GET /me', async () => {
    let resolve: (user: typeof APPLIED) => void = () => undefined

    mockFetchProfile.mockReturnValue(
      new Promise((done) => {
        resolve = done
      }),
    )

    const first = refreshDuePendingTimezone()
    const second = refreshDuePendingTimezone()

    expect(second).toBe(first)
    resolve(APPLIED)
    await first

    expect(mockFetchProfile).toHaveBeenCalledTimes(1)
    expect(authStore.getState().user?.timezone).toBe('Asia/Makassar')
  })

  it('gagal diabaikan tanpa mengubah sesi; pemicu berikutnya mencoba lagi', async () => {
    mockFetchProfile.mockRejectedValueOnce(new Error('jaringan'))

    await expect(refreshDuePendingTimezone()).resolves.toBeUndefined()
    expect(authStore.getState().user?.timezone).toBe('Asia/Jakarta')

    mockFetchProfile.mockResolvedValueOnce(APPLIED)
    await refreshDuePendingTimezone()

    expect(mockFetchProfile).toHaveBeenCalledTimes(2)
    expect(authStore.getState().user).toMatchObject({
      timezone: 'Asia/Makassar',
      pendingTimezone: null,
    })
  })
})
