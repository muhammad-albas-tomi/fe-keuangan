import { api } from '#/lib/axios'
import {
  fetchPushConfig,
  registerPushSubscription,
  unregisterPushSubscription,
} from '#/lib/notifications/api'
import type {
  PushSubscriptionDto,
  PushSubscriptionInput,
} from '#/types/api/notifications'

import { item, ok, requests, serve } from '../budgets/fixtures'

const ENDPOINT = 'https://fcm.googleapis.com/fcm/send/abc'

describe('lib/notifications/api', () => {
  it('fetchPushConfig: GET /push/config', async () => {
    serve({
      'GET /push/config': (config) =>
        item(config, { vapidPublicKey: 'BPublik' }),
    })

    await expect(fetchPushConfig()).resolves.toEqual({
      vapidPublicKey: 'BPublik',
    })
    expect(decodeURIComponent(api.getUri(requests[0]))).toMatch(
      /\/push\/config$/,
    )
  })

  it('registerPushSubscription: POST hanya field kontrak (tanpa expirationTime dari toJSON)', async () => {
    const created: PushSubscriptionDto = {
      id: 'sub-1',
      endpoint: ENDPOINT,
      userAgent: 'Firefox',
      createdAt: '2026-12-23T03:00:00.000Z',
    }
    const fromToJson = {
      endpoint: ENDPOINT,
      expirationTime: null,
      keys: { p256dh: 'p256', auth: 'rahasia-auth' },
      userAgent: 'Firefox',
    }

    serve({
      'POST /me/push-subscriptions': (config) => item(config, created),
    })

    await expect(
      registerPushSubscription(fromToJson as PushSubscriptionInput),
    ).resolves.toEqual(created)
    expect(requests[0].method).toBe('post')
    expect(JSON.parse(requests[0].data as string)).toEqual({
      endpoint: ENDPOINT,
      keys: { p256dh: 'p256', auth: 'rahasia-auth' },
      userAgent: 'Firefox',
    })
  })

  it('unregisterPushSubscription: DELETE membawa body {endpoint}, 204', async () => {
    serve({
      'DELETE /me/push-subscriptions': (config) => ok(config, '', 204),
    })

    await expect(unregisterPushSubscription(ENDPOINT)).resolves.toBeUndefined()
    expect(requests[0].method).toBe('delete')
    expect(JSON.parse(requests[0].data as string)).toEqual({
      endpoint: ENDPOINT,
    })
    expect(requests[0].headers['Content-Type']).toBe('application/json')
  })
})
