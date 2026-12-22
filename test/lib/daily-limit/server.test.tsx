import './../db/structured-clone'
import 'fake-indexeddb/auto'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import { deleteDB } from 'idb'
import type { ReactNode } from 'react'

import { api } from '#/lib/axios'
import { AuthProvider } from '#/lib/auth/context'
import { authStore } from '#/lib/auth/store'
import { closeDb } from '#/lib/db/database'
import { DAILY_LIMIT_SERVER_KEY, DB_NAME } from '#/lib/db/schema'
import { kvGet, kvSet } from '#/lib/db/stores'
import {
  fetchServerDailyLimit,
  useServerDailyLimit,
} from '#/lib/daily-limit/server'
import type { DailyLimitDto } from '#/types/api/daily-limit'
import type { LocalDate } from '#/types/api/transaction'

import { httpError, makeSession, networkError } from '../auth/fixtures'
import { item, requests, serve } from '../budgets/fixtures'

// 05:00Z = 12:00 WIB, 22 Des 2026.
const NOW = new Date('2026-12-22T05:00:00.000Z')
const TODAY = '2026-12-22'

function makeDailyLimit(overrides: Partial<DailyLimitDto> = {}): DailyLimitDto {
  return {
    date: TODAY,
    source: 'live',
    periodStart: '2026-12-01',
    periodEnd: '2026-12-31',
    totalDays: 31,
    daysLeft: 10,
    flexibleFund: 3_500_000,
    spentBeforeToday: 2_000_000,
    spentToday: 50_000,
    limit: 150_000,
    remainingToday: 100_000,
    remainingPeriod: 1_450_000,
    status: 'green',
    initialPlan: 112_903,
    carryOver: 100_000,
    ...overrides,
  }
}

function setup(props: { enabled: boolean; date?: LocalDate }) {
  const client = new QueryClient()
  const wrapper = ({ children }: { children: ReactNode }) => (
    <AuthProvider>
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    </AuthProvider>
  )

  return renderHook(
    (current: { enabled: boolean; date?: LocalDate }) =>
      useServerDailyLimit(current),
    { wrapper, initialProps: props },
  )
}

function offline() {
  jest.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
}

describe('lib/daily-limit/server', () => {
  beforeEach(() => {
    // Hanya `Date` yang dipalsukan: IndexedDB palsu dan `waitFor` butuh timer asli.
    jest.useFakeTimers({
      now: NOW,
      doNotFake: [
        'hrtime',
        'nextTick',
        'performance',
        'queueMicrotask',
        'requestAnimationFrame',
        'cancelAnimationFrame',
        'requestIdleCallback',
        'cancelIdleCallback',
        'setImmediate',
        'clearImmediate',
        'setInterval',
        'clearInterval',
        'setTimeout',
        'clearTimeout',
      ],
    })
    authStore.getState().setSession(makeSession('token'))
  })

  afterEach(async () => {
    jest.useRealTimers()
    jest.restoreAllMocks()
    await closeDb()
    await deleteDB(DB_NAME)
  })

  describe('fetchServerDailyLimit', () => {
    it('tanpa tanggal: tanpa query string; dengan tanggal: ?date=', async () => {
      serve({
        'GET /daily-limit': (config) => item(config, makeDailyLimit()),
      })

      await fetchServerDailyLimit()
      await fetchServerDailyLimit('2026-12-20')

      expect(api.getUri(requests[0])).toMatch(/\/daily-limit$/)
      expect(api.getUri(requests[1])).toMatch(/\/daily-limit\?date=2026-12-20$/)
    })
  })

  describe('useServerDailyLimit', () => {
    it('enabled false: tidak ada request', async () => {
      serve({})

      const { result } = setup({ enabled: false })

      await act(async () => {
        await Promise.resolve()
      })
      expect(result.current.fetchStatus).toBe('idle')
      expect(requests).toHaveLength(0)
    })

    it('online: hasil live hari ini dari server dan ditulis ke kv bersama tanggalnya', async () => {
      const fresh = makeDailyLimit({ limit: 160_000 })

      await kvSet(DAILY_LIMIT_SERVER_KEY, makeDailyLimit({ limit: 1 }))
      serve({ 'GET /daily-limit': (config) => item(config, fresh) })

      const { result } = setup({ enabled: true })

      await waitFor(() => expect(result.current.data?.source).toBe('server'))
      expect(result.current.data?.dailyLimit).toEqual(fresh)
      expect(await kvGet(DAILY_LIMIT_SERVER_KEY)).toEqual(fresh)
    })

    it('offline: cache hari ini dipakai tanpa request', async () => {
      const cached = makeDailyLimit()

      await kvSet(DAILY_LIMIT_SERVER_KEY, cached)
      offline()
      serve({})

      const { result } = setup({ enabled: true })

      await waitFor(() => expect(result.current.data?.source).toBe('cache'))
      expect(result.current.data?.dailyLimit).toEqual(cached)
      expect(requests).toHaveLength(0)
    })

    it('cache tanggal usang (kemarin) diabaikan: offline jadi error jaringan', async () => {
      await kvSet(
        DAILY_LIMIT_SERVER_KEY,
        makeDailyLimit({ date: '2026-12-21' }),
      )
      offline()
      serve({ 'GET /daily-limit': (config) => networkError(config) })

      const { result } = setup({ enabled: true })

      await waitFor(() => expect(result.current.isError).toBe(true))
      expect(result.current.data).toBeUndefined()
      expect(requests).toHaveLength(1)
    })

    it('jaringan gagal saat online: cache hari ini dipakai', async () => {
      await kvSet(DAILY_LIMIT_SERVER_KEY, makeDailyLimit())
      serve({ 'GET /daily-limit': (config) => networkError(config) })

      const { result } = setup({ enabled: true })

      await waitFor(() => expect(result.current.data?.source).toBe('cache'))
    })

    it('tanggal lampau: snapshot tidak menimpa cache, dan cache hari ini tidak dipakai untuknya', async () => {
      const today = makeDailyLimit()
      const snapshot = makeDailyLimit({
        date: '2026-12-20',
        source: 'snapshot',
      })

      await kvSet(DAILY_LIMIT_SERVER_KEY, today)
      serve({ 'GET /daily-limit': (config) => item(config, snapshot) })

      const past = setup({ enabled: true, date: '2026-12-20' })

      await waitFor(() =>
        expect(past.result.current.data?.source).toBe('server'),
      )
      expect(past.result.current.data?.dailyLimit).toEqual(snapshot)
      expect(await kvGet(DAILY_LIMIT_SERVER_KEY)).toEqual(today)

      serve({ 'GET /daily-limit': (config) => networkError(config) })

      const failed = setup({ enabled: true, date: '2026-12-21' })

      await waitFor(() => expect(failed.result.current.isError).toBe(true))
    })

    it('error server (mis. budgetNotFound) diteruskan walau ada cache', async () => {
      await kvSet(DAILY_LIMIT_SERVER_KEY, makeDailyLimit())
      serve({
        'GET /daily-limit': (config) =>
          httpError(config, 404, ['budgetNotFound']),
      })

      const { result } = setup({ enabled: true })

      await waitFor(() => expect(result.current.isError).toBe(true))
      expect(result.current.error).toMatchObject({ status: 404 })
    })
  })
})
