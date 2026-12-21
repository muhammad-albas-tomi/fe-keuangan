import { act, renderHook } from '@testing-library/react'

import { authStore, defaultInitState } from '#/lib/auth/store'
import { createTransactionSyncRunner } from '#/lib/sync/transactions-sync'
import { useTransactionSync } from '#/lib/sync/use-transaction-sync'
import { requestSync } from '#/lib/transactions/sync-trigger'

import { makeSession } from '../auth/fixtures'

jest.mock('#/lib/sync/transactions-sync', () => ({
  createTransactionSyncRunner: jest.fn(),
}))

const runner = {
  run: jest.fn(() => Promise.resolve()),
  start: jest.fn(),
  stop: jest.fn(),
  getRetryDelay: jest.fn(() => null),
}

beforeEach(() => {
  jest.clearAllMocks()
  jest.mocked(createTransactionSyncRunner).mockReturnValue(runner)
  authStore.setState(defaultInitState)
})

describe('lib/sync/use-transaction-sync', () => {
  it('menyalakan runner saat dipasang dan mematikannya saat dilepas', () => {
    const { unmount } = renderHook(() => useTransactionSync())

    expect(runner.start).toHaveBeenCalledTimes(1)
    expect(runner.stop).not.toHaveBeenCalled()

    unmount()

    expect(runner.stop).toHaveBeenCalledTimes(1)
  })

  it('status menjadi authenticated memicu sinkron (F3), termasuk pulih dari offline', () => {
    authStore.setState({ ...defaultInitState, status: 'offline' })
    renderHook(() => useTransactionSync())
    runner.run.mockClear()

    act(() => authStore.getState().setSession(makeSession('access')))

    expect(runner.run).toHaveBeenCalledTimes(1)
  })

  it('refresh token saat sudah authenticated tidak memicu sinkron ekstra', () => {
    authStore.getState().setSession(makeSession('access'))
    renderHook(() => useTransactionSync())
    runner.run.mockClear()

    act(() => authStore.getState().setSession(makeSession('access-baru')))
    act(() => authStore.getState().clear('anonymous'))

    expect(runner.run).not.toHaveBeenCalled()
  })

  it('mendaftarkan pemicu untuk tulis lokal dan melepasnya saat unmount', () => {
    const { unmount } = renderHook(() => useTransactionSync())

    runner.run.mockClear()
    requestSync()
    expect(runner.run).toHaveBeenCalledTimes(1)

    unmount()
    requestSync()
    expect(runner.run).toHaveBeenCalledTimes(1)
  })

  it('setelah unmount, perubahan sesi tidak lagi memicu sinkron', () => {
    const { unmount } = renderHook(() => useTransactionSync())

    unmount()
    runner.run.mockClear()
    act(() => authStore.getState().setSession(makeSession('access')))

    expect(runner.run).not.toHaveBeenCalled()
  })
})
