import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'

import { NETWORK_ERROR_MESSAGE } from '#/lib/auth'
import { api } from '#/lib/axios'
import { errorMessages } from '#/lib/errors/map'
import { mapNotificationError } from '#/lib/notifications/errors'
import {
  useNotificationSettings,
  usePushConfig,
  useSendTestNotification,
  useUpdateNotificationSettings,
} from '#/lib/notifications/queries'
import type { NotificationSettings } from '#/types/api/notifications'

import { httpError, item, requests, serve } from '../budgets/fixtures'
import { fieldError } from '../recurring/fixtures'

function setup() {
  const client = new QueryClient()
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  )

  return { client, wrapper }
}

function uri(index = 0) {
  return decodeURIComponent(api.getUri(requests[index]))
}

const DEFAULTS: NotificationSettings = {
  limit80: true,
  limit100: true,
  dailySummary: true,
  summaryHour: 20,
  billReminder: true,
}

describe('lib/notifications/queries', () => {
  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('usePushConfig: GET /push/config; null = belum dikonfigurasi', async () => {
    const { wrapper } = setup()

    serve({
      'GET /push/config': (config) => item(config, { vapidPublicKey: null }),
    })

    const { result } = renderHook(() => usePushConfig(), { wrapper })

    await waitFor(() =>
      expect(result.current.data).toEqual({ vapidPublicKey: null }),
    )
    expect(uri()).toMatch(/\/push\/config$/)
  })

  describe('pengaturan', () => {
    async function loaded() {
      const { wrapper } = setup()

      serve({
        'GET /me/notification-settings': (config) => item(config, DEFAULTS),
        'PUT /me/notification-settings': (config) =>
          item(config, JSON.parse(config.data as string)),
      })

      const view = renderHook(
        () => ({
          settings: useNotificationSettings(),
          update: useUpdateNotificationSettings(),
        }),
        { wrapper },
      )

      await waitFor(() =>
        expect(view.result.current.settings.data).toEqual(DEFAULTS),
      )

      return view
    }

    it('GET /me/notification-settings', async () => {
      await loaded()

      expect(requests[0].method).toBe('get')
      expect(uri()).toMatch(/\/me\/notification-settings$/)
    })

    it('PUT: objek lengkap (tanpa field tambahan); hasil server menggantikan cache tanpa ambil ulang', async () => {
      const view = await loaded()
      const next = { ...DEFAULTS, dailySummary: false, summaryHour: 21 }

      await act(async () => {
        await view.result.current.update.mutateAsync({
          ...next,
          id: 'baris-db',
        } as NotificationSettings)
      })

      const put = requests[1]

      expect(put.method).toBe('put')
      expect(put.url).toBe('/me/notification-settings')
      expect(JSON.parse(put.data as string)).toEqual(next)
      await waitFor(() =>
        expect(view.result.current.settings.data).toEqual(next),
      )
      expect(requests.filter((r) => r.method === 'get')).toHaveLength(1)
    })

    it('PUT 400 summaryHour: cache tetap, error menempel ke field', async () => {
      const view = await loaded()

      serve({
        'PUT /me/notification-settings': (config) =>
          fieldError(config, 400, [{ attr: 'summaryHour', code: 'max' }]),
      })

      let error: unknown

      await act(async () => {
        error = await view.result.current.update
          .mutateAsync({ ...DEFAULTS, summaryHour: 24 })
          .catch((reason: unknown) => reason)
      })

      expect(mapNotificationError(error)).toEqual({
        summaryHour: errorMessages.max,
      })
      expect(view.result.current.settings.data).toEqual(DEFAULTS)
    })
  })

  describe('notifikasi uji', () => {
    it('POST /me/notifications/test tanpa body', async () => {
      const { wrapper } = setup()
      const outcome = { sent: 2, removed: 1, failed: 0 }

      serve({
        'POST /me/notifications/test': (config) => item(config, outcome),
      })

      const { result } = renderHook(() => useSendTestNotification(), {
        wrapper,
      })

      await act(async () => {
        await expect(result.current.mutateAsync()).resolves.toEqual(outcome)
      })

      expect(requests[0].method).toBe('post')
      expect(requests[0].data).toBeUndefined()
    })

    it('409 noPushSubscription jadi pesan form', async () => {
      const { wrapper } = setup()

      serve({
        'POST /me/notifications/test': (config) =>
          httpError(config, 409, ['noPushSubscription']),
      })

      const { result } = renderHook(() => useSendTestNotification(), {
        wrapper,
      })
      let error: unknown

      await act(async () => {
        error = await result.current
          .mutateAsync()
          .catch((reason: unknown) => reason)
      })

      expect(mapNotificationError(error)).toEqual({
        form: errorMessages.noPushSubscription,
      })
    })
  })

  it('offline: PUT dan notifikasi uji ditolak tanpa request', async () => {
    const { wrapper } = setup()

    jest.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    serve({})

    const { result } = renderHook(
      () => ({
        update: useUpdateNotificationSettings(),
        test: useSendTestNotification(),
      }),
      { wrapper },
    )
    let error: unknown

    await act(async () => {
      error = await result.current.update
        .mutateAsync(DEFAULTS)
        .catch((reason: unknown) => reason)
    })
    await act(async () => {
      await expect(result.current.test.mutateAsync()).rejects.toMatchObject({
        type: 'network_error',
      })
    })

    expect(mapNotificationError(error)).toEqual({ form: NETWORK_ERROR_MESSAGE })
    expect(requests).toHaveLength(0)
  })
})
