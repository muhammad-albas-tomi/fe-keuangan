import { act, renderHook } from '@testing-library/react'

import type { RefreshResult } from '#/lib/auth'
import { authStore, defaultInitState } from '#/lib/auth/store'
import { navigation } from '#/lib/axios'
import { useSessionRecovery } from '#/lib/lock/recovery'

const mockRefresh = jest.fn<Promise<RefreshResult>, []>()

jest.mock('#/lib/auth', () => ({ refreshSession: () => mockRefresh() }))

async function goOnline() {
  await act(async () => {
    window.dispatchEvent(new Event('online'))
  })
}

beforeEach(() => {
  mockRefresh.mockReset()
  authStore.setState(defaultInitState)
  jest.spyOn(navigation, 'toSignIn').mockImplementation()
})

afterEach(() => jest.restoreAllMocks())

describe('useSessionRecovery', () => {
  it.each(['unknown', 'authenticated', 'anonymous'] as const)(
    'status %s: koneksi kembali tidak memicu refresh',
    async (status) => {
      authStore.setState({ ...defaultInitState, status })
      renderHook(() => useSessionRecovery())

      await goOnline()

      expect(mockRefresh).not.toHaveBeenCalled()
    },
  )

  it('offline: koneksi kembali memicu refresh; masih offline → tetap baca-saja', async () => {
    authStore.setState({ ...defaultInitState, status: 'offline' })
    mockRefresh.mockResolvedValue('offline')
    renderHook(() => useSessionRecovery())

    await goOnline()
    await goOnline()

    expect(mockRefresh).toHaveBeenCalledTimes(2)
    expect(navigation.toSignIn).not.toHaveBeenCalled()
  })

  it('offline: sesi ditolak → layar masuk dengan tujuan saat ini', async () => {
    authStore.setState({ ...defaultInitState, status: 'offline' })
    mockRefresh.mockResolvedValue('anonymous')
    renderHook(() => useSessionRecovery())

    await goOnline()

    expect(navigation.toSignIn).toHaveBeenCalledWith({ redirect: '/' })
  })

  it('berhenti mendengarkan setelah status pulih atau komponen dilepas', async () => {
    authStore.setState({ ...defaultInitState, status: 'offline' })
    mockRefresh.mockResolvedValue('authenticated')
    const { unmount } = renderHook(() => useSessionRecovery())

    act(() => authStore.setState({ status: 'authenticated' }))
    await goOnline()

    expect(mockRefresh).not.toHaveBeenCalled()

    act(() => authStore.setState({ status: 'offline' }))
    unmount()
    await goOnline()

    expect(mockRefresh).not.toHaveBeenCalled()
  })
})
