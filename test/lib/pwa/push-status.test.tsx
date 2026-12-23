import '../db/structured-clone'
import 'fake-indexeddb/auto'
import { act, renderHook, waitFor } from '@testing-library/react'
import { deleteDB } from 'idb'

import { authStore, defaultInitState } from '#/lib/auth/store'
import { closeDb } from '#/lib/db/database'
import { ensureOwner } from '#/lib/db/owner'
import { DB_NAME, PUSH_ENDPOINT_KEY } from '#/lib/db/schema'
import { kvSet } from '#/lib/db/stores'
import { usePushActive, usePushOwnerGuard } from '#/lib/pwa/push-status'

import { makeSession } from '../auth/fixtures'
import {
  VAPID_KEY,
  installFakePush,
  nextEndpoint,
  uninstallFakePush,
} from './fake-push'

jest.mock('#/lib/notifications/api', () => ({
  registerPushSubscription: jest.fn(),
  unregisterPushSubscription: jest.fn(),
}))

const USER_ID = '11111111-1111-4111-8111-111111111111'

describe('lib/pwa/push-status', () => {
  beforeEach(async () => {
    authStore.setState(defaultInitState)
    await ensureOwner(USER_ID)
  })

  afterEach(async () => {
    uninstallFakePush()
    await closeDb()
    await deleteDB(DB_NAME)
  })

  describe('usePushActive', () => {
    it('undefined selama diperiksa, lalu true bila endpoint sama dengan milik akun', async () => {
      const existing = { endpoint: nextEndpoint(), key: VAPID_KEY }

      installFakePush({ permission: 'granted', existing })
      await kvSet(PUSH_ENDPOINT_KEY, existing.endpoint)

      const { result } = renderHook(() => usePushActive())

      expect(result.current).toBeUndefined()
      await waitFor(() => expect(result.current).toBe(true))
    })

    it('false bila langganan peramban bukan milik akun ini', async () => {
      installFakePush({
        permission: 'granted',
        existing: { endpoint: nextEndpoint(), key: VAPID_KEY },
      })
      await kvSet(PUSH_ENDPOINT_KEY, nextEndpoint())

      const { result } = renderHook(() => usePushActive())

      await waitFor(() => expect(result.current).toBe(false))
    })

    it('false bila izin belum diberikan', async () => {
      const existing = { endpoint: nextEndpoint(), key: VAPID_KEY }

      installFakePush({ permission: 'default', existing })
      await kvSet(PUSH_ENDPOINT_KEY, existing.endpoint)

      const { result } = renderHook(() => usePushActive())

      await waitFor(() => expect(result.current).toBe(false))
    })

    it('diperiksa ulang saat tab kembali terlihat', async () => {
      const existing = { endpoint: nextEndpoint(), key: VAPID_KEY }
      const browser = installFakePush({ permission: 'granted', existing })

      await kvSet(PUSH_ENDPOINT_KEY, existing.endpoint)

      const { result } = renderHook(() => usePushActive())

      await waitFor(() => expect(result.current).toBe(true))

      // Izin dicabut dari pengaturan peramban selagi tab di latar.
      browser.permission = 'denied'
      act(() => {
        document.dispatchEvent(new Event('visibilitychange'))
      })

      await waitFor(() => expect(result.current).toBe(false))
    })
  })

  describe('usePushOwnerGuard', () => {
    it('sesi belum siap: langganan tidak disentuh', async () => {
      const browser = installFakePush({
        permission: 'granted',
        existing: { endpoint: nextEndpoint(), key: VAPID_KEY },
      })
      const subscription = browser.subscription

      authStore.setState({ ...defaultInitState, status: 'offline' })
      renderHook(() => usePushOwnerGuard())
      await act(async () => {
        await Promise.resolve()
      })

      expect(subscription?.unsubscribe).not.toHaveBeenCalled()
    })

    it('sesi siap: langganan akun lain dicabut di peramban', async () => {
      const browser = installFakePush({
        permission: 'granted',
        existing: { endpoint: nextEndpoint(), key: VAPID_KEY },
      })

      renderHook(() => usePushOwnerGuard())
      act(() => {
        authStore.getState().setSession(makeSession('access'))
      })

      await waitFor(() => expect(browser.subscription).toBeNull())
    })
  })
})
