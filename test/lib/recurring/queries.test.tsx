import './../db/structured-clone'
import 'fake-indexeddb/auto'
import {
  QueryClient,
  QueryClientProvider,
  onlineManager,
} from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import { deleteDB } from 'idb'
import type { ReactNode } from 'react'

import { NETWORK_ERROR_MESSAGE } from '#/lib/auth'
import { api } from '#/lib/axios'
import { closeDb } from '#/lib/db/database'
import { DB_NAME, RECURRING_LIST_KEY } from '#/lib/db/schema'
import { kvGet, kvSet } from '#/lib/db/stores'
import { mapRecurringError } from '#/lib/recurring/errors'
import {
  useDeleteRecurring,
  usePauseRecurring,
  useRecurringRules,
  useSaveRecurring,
  useUpcomingRecurring,
} from '#/lib/recurring/queries'
import { errorMessages } from '#/lib/errors/map'
import type { RecurringRuleDto } from '#/types/api/recurring'

import {
  fieldError,
  item,
  list,
  makeRule,
  makeUpcoming,
  networkError,
  ok,
  requests,
  serve,
} from './fixtures'

function setup() {
  const client = new QueryClient()
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  )

  return { client, wrapper }
}

function setOnline(value: boolean) {
  jest.spyOn(navigator, 'onLine', 'get').mockReturnValue(value)
  act(() => {
    window.dispatchEvent(new Event(value ? 'online' : 'offline'))
  })
}

/** URL lengkap request ke-`index` (path + query string hasil serialisasi axios). */
function uri(index = 0) {
  return decodeURIComponent(api.getUri(requests[index]))
}

function count(method: string, url: string) {
  return requests.filter((r) => r.method === method && r.url === url).length
}

const RULES = [
  makeRule({
    id: 'a',
    name: 'Air',
    nextRunOn: '2026-12-28',
    createdAt: '2026-12-01T00:00:00.000Z',
  }),
  makeRule({
    id: 'b',
    name: 'Bensin',
    nextRunOn: null,
    pausedAt: '2026-12-10T00:00:00.000Z',
    createdAt: '2026-12-02T00:00:00.000Z',
  }),
  makeRule({
    id: 'c',
    name: 'Cicilan',
    nextRunOn: '2026-12-23',
    createdAt: '2026-12-03T00:00:00.000Z',
  }),
  makeRule({
    id: 'd',
    name: 'Donasi',
    nextRunOn: null,
    pausedAt: '2026-12-11T00:00:00.000Z',
    createdAt: '2026-12-04T00:00:00.000Z',
  }),
]

describe('lib/recurring/queries', () => {
  afterEach(async () => {
    jest.restoreAllMocks()
    // `onlineManager` global ikut event `offline` dari `setOnline(false)`.
    onlineManager.setOnline(true)
    await closeDb()
    await deleteDB(DB_NAME)
  })

  describe('useRecurringRules', () => {
    it('bawaan: daftar lengkap tanpa paginasi, ditulis ke kv, tidak baca-saja', async () => {
      const { wrapper } = setup()

      serve({ 'GET /recurring': (config) => list(config, RULES) })

      const { result } = renderHook(() => useRecurringRules(), { wrapper })

      await waitFor(() => expect(result.current.data?.source).toBe('server'))
      expect(uri()).toMatch(
        /\/recurring\?status=all&isPaginate=false&orderBy=createdAt:DESC$/,
      )
      expect(result.current.data?.rules).toEqual(RULES)
      expect(result.current.readOnly).toBe(false)
      expect(await kvGet(RECURRING_LIST_KEY)).toEqual(RULES)
    })

    it('status/paginasi/urutan diteruskan ke query string; hasil tersaring tidak menimpa cache', async () => {
      const { wrapper } = setup()
      const cached = [makeRule({ id: 'lama' })]

      await kvSet(RECURRING_LIST_KEY, cached)
      serve({ 'GET /recurring': (config) => list(config, [RULES[1]]) })

      const { result } = renderHook(
        () =>
          useRecurringRules({
            status: 'paused',
            isPaginate: true,
            page: 2,
            limit: 5,
            orderBy: 'nextRunOn:ASC',
          }),
        { wrapper },
      )

      await waitFor(() => expect(result.current.data?.source).toBe('server'))
      expect(uri()).toMatch(
        /\/recurring\?status=paused&isPaginate=true&orderBy=nextRunOn:ASC&page=2&limit=5$/,
      )
      expect(await kvGet(RECURRING_LIST_KEY)).toEqual(cached)
    })

    it('online sukses: cache kv lama tidak dipakai', async () => {
      const { wrapper } = setup()
      const fresh = [makeRule({ id: 'server' })]

      await kvSet(RECURRING_LIST_KEY, [makeRule({ id: 'lama' })])
      serve({ 'GET /recurring': (config) => list(config, fresh) })

      const { result } = renderHook(() => useRecurringRules(), { wrapper })

      await waitFor(() => expect(result.current.data).toBeDefined())
      expect(result.current.data?.source).toBe('server')
      expect(result.current.data?.rules).toEqual(fresh)
      expect(await kvGet(RECURRING_LIST_KEY)).toEqual(fresh)
    })

    it('offline: dari kv tanpa request, baca-saja', async () => {
      const { wrapper } = setup()

      await kvSet(RECURRING_LIST_KEY, RULES)
      jest.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
      serve({})

      const { result } = renderHook(() => useRecurringRules(), { wrapper })

      await waitFor(() => expect(result.current.data?.source).toBe('cache'))
      expect(result.current.data?.rules.map((r) => r.id)).toEqual([
        'd',
        'c',
        'b',
        'a',
      ])
      expect(result.current.readOnly).toBe(true)
      expect(requests).toHaveLength(0)
    })

    it('offline: status, urutan (null terakhir untuk ASC), dan halaman diturunkan dari cache', async () => {
      const { wrapper } = setup()

      await kvSet(RECURRING_LIST_KEY, RULES)
      jest.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
      serve({})

      const { result } = renderHook(
        () => ({
          active: useRecurringRules({
            status: 'active',
            orderBy: 'nextRunOn:ASC',
          }),
          all: useRecurringRules({ orderBy: 'nextRunOn:ASC' }),
          page: useRecurringRules({
            isPaginate: true,
            page: 2,
            limit: 3,
            orderBy: 'name:ASC',
          }),
        }),
        { wrapper },
      )

      await waitFor(() => expect(result.current.page.data).toBeDefined())
      expect(result.current.active.data?.rules.map((r) => r.id)).toEqual([
        'c',
        'a',
      ])
      expect(result.current.all.data?.rules.map((r) => r.id)).toEqual([
        'c',
        'a',
        'b',
        'd',
      ])
      expect(result.current.page.data?.rules.map((r) => r.id)).toEqual(['d'])
      expect(result.current.page.data?.meta).toEqual({
        page: 2,
        totalPage: 2,
        totalData: 4,
      })
    })

    it('online tetapi jaringan gagal: jatuh ke cache', async () => {
      const { wrapper } = setup()

      await kvSet(RECURRING_LIST_KEY, RULES)
      serve({ 'GET /recurring': (config) => networkError(config) })

      const { result } = renderHook(() => useRecurringRules(), { wrapper })

      await waitFor(() => expect(result.current.data?.source).toBe('cache'))
      expect(result.current.readOnly).toBe(true)
    })

    it('offline tanpa cache: error jaringan tanpa retry', async () => {
      const { wrapper } = setup()

      jest.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
      serve({ 'GET /recurring': (config) => networkError(config) })

      const { result } = renderHook(() => useRecurringRules(), { wrapper })

      await waitFor(() => expect(result.current.isError).toBe(true))
      expect(requests).toHaveLength(1)
    })

    it('error server (bukan jaringan) tidak ditutupi cache', async () => {
      const { wrapper } = setup()

      await kvSet(RECURRING_LIST_KEY, RULES)
      serve({
        'GET /recurring': (config) =>
          fieldError(config, 400, [{ attr: 'orderBy', code: 'isIn' }]),
      })

      const { result } = renderHook(() => useRecurringRules(), { wrapper })

      await waitFor(() => expect(result.current.isError).toBe(true))
      expect(result.current.data).toBeUndefined()
    })

    it('koneksi kembali: mengambil ulang dan keluar dari baca-saja', async () => {
      const { wrapper } = setup()
      const fresh = [makeRule({ id: 'server' })]

      await kvSet(RECURRING_LIST_KEY, RULES)
      jest.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
      serve({ 'GET /recurring': (config) => list(config, fresh) })

      const { result } = renderHook(() => useRecurringRules(), { wrapper })

      await waitFor(() => expect(result.current.data?.source).toBe('cache'))

      setOnline(true)

      await waitFor(() => expect(result.current.data?.source).toBe('server'))
      expect(result.current.data?.rules).toEqual(fresh)
      expect(result.current.readOnly).toBe(false)
    })
  })

  describe('useUpcomingRecurring', () => {
    it('GET /recurring/upcoming?days=', async () => {
      const { wrapper } = setup()
      const upcoming = [makeUpcoming()]

      serve({ 'GET /recurring/upcoming': (config) => item(config, upcoming) })

      const { result } = renderHook(() => useUpcomingRecurring({ days: 3 }), {
        wrapper,
      })

      await waitFor(() => expect(result.current.data).toEqual(upcoming))
      expect(uri()).toMatch(/\/recurring\/upcoming\?days=3$/)
    })
  })

  describe('mutasi', () => {
    async function loaded(initial: RecurringRuleDto[] = [makeRule()]) {
      const { client, wrapper } = setup()
      let server = initial
      const created = makeRule({ id: 'baru', name: 'Gaji' })
      const paused = makeRule({
        pausedAt: '2026-12-22T04:00:00.000Z',
        nextRunOn: null,
      })

      serve({
        'GET /recurring': (config) => list(config, server),
        'GET /recurring/upcoming': (config) => item(config, []),
        'POST /recurring': (config) => {
          server = [...server, created]

          return item(config, created)
        },
        'PATCH /recurring/rule-1': (config) => {
          const body = JSON.parse(config.data as string) as {
            paused?: boolean
            amount?: number
          }
          const updated =
            body.paused === true ? paused : makeRule({ amount: body.amount })

          server = [updated]

          return item(config, updated)
        },
        'DELETE /recurring/rule-1': (config) => {
          server = []

          return ok(config, undefined, 204)
        },
      })

      const view = renderHook(
        () => ({
          rules: useRecurringRules(),
          upcoming: useUpcomingRecurring(),
          save: useSaveRecurring(),
          pause: usePauseRecurring(),
          remove: useDeleteRecurring(),
        }),
        { wrapper },
      )

      await waitFor(() => {
        expect(view.result.current.rules.data).toBeDefined()
        expect(view.result.current.upcoming.data).toBeDefined()
      })

      return { client, view }
    }

    it('buat: POST body apa adanya; daftar dan upcoming diambil ulang; kv diperbarui', async () => {
      const { view } = await loaded()
      const input = {
        name: 'Gaji',
        type: 'income' as const,
        accountId: 'acc-1',
        categoryId: null,
        amount: 8_000_000,
        note: null,
        frequency: 'monthly' as const,
        dayOfWeek: null,
        dayOfMonth: 25,
        startOn: '2026-12-25',
      }

      await act(async () => {
        await view.result.current.save.mutateAsync({ input })
      })

      expect(
        JSON.parse(requests.find((r) => r.method === 'post')?.data as string),
      ).toEqual(input)
      // Satu muatan awal + satu ambil ulang setelah invalidasi.
      expect(count('get', '/recurring')).toBe(2)
      expect(count('get', '/recurring/upcoming')).toBe(2)
      await waitFor(() =>
        expect(view.result.current.rules.data?.rules.map((r) => r.id)).toEqual([
          'rule-1',
          'baru',
        ]),
      )
      expect(
        (await kvGet<RecurringRuleDto[]>(RECURRING_LIST_KEY))?.map((r) => r.id),
      ).toEqual(['rule-1', 'baru'])
    })

    it('ubah: PATCH ke id yang benar dengan field sebagian', async () => {
      const { view } = await loaded()

      await act(async () => {
        await view.result.current.save.mutateAsync({
          id: 'rule-1',
          input: { amount: 400_000 },
        })
      })

      const patch = requests.find((r) => r.method === 'patch')

      expect(patch?.url).toBe('/recurring/rule-1')
      expect(JSON.parse(patch?.data as string)).toEqual({ amount: 400_000 })
      await waitFor(() =>
        expect(view.result.current.rules.data?.rules[0].amount).toBe(400_000),
      )
    })

    it('jeda: PATCH {paused: true}; kv dan daftar memuat pausedAt, upcoming diambil ulang', async () => {
      const { view } = await loaded()

      await act(async () => {
        await view.result.current.pause.mutateAsync({
          id: 'rule-1',
          paused: true,
        })
      })

      expect(
        JSON.parse(requests.find((r) => r.method === 'patch')?.data as string),
      ).toEqual({ paused: true })
      expect(count('get', '/recurring/upcoming')).toBe(2)
      await waitFor(() =>
        expect(
          view.result.current.rules.data?.rules[0].pausedAt,
        ).not.toBeNull(),
      )
      expect(
        (await kvGet<RecurringRuleDto[]>(RECURRING_LIST_KEY))?.[0].nextRunOn,
      ).toBeNull()
    })

    it('hapus: DELETE; hilang dari kv dan daftar, upcoming diambil ulang', async () => {
      const { view } = await loaded()

      await act(async () => {
        await view.result.current.remove.mutateAsync('rule-1')
      })

      expect(requests.some((r) => r.method === 'delete')).toBe(true)
      expect(count('get', '/recurring/upcoming')).toBe(2)
      await waitFor(() =>
        expect(view.result.current.rules.data?.rules).toEqual([]),
      )
      expect(await kvGet(RECURRING_LIST_KEY)).toEqual([])
    })

    it('offline: mutasi ditolak tanpa request, pesan koneksi; cache tetap', async () => {
      const { view } = await loaded()

      setOnline(false)
      serve({})

      let error: unknown

      await act(async () => {
        error = await view.result.current.remove
          .mutateAsync('rule-1')
          .catch((reason: unknown) => reason)
      })
      await act(async () => {
        await expect(
          view.result.current.pause.mutateAsync({ id: 'rule-1', paused: true }),
        ).rejects.toMatchObject({ type: 'network_error' })
      })

      expect(requests).toHaveLength(0)
      expect(mapRecurringError(error)).toEqual({ form: NETWORK_ERROR_MESSAGE })
      expect(view.result.current.rules.readOnly).toBe(true)
      expect(
        (await kvGet<RecurringRuleDto[]>(RECURRING_LIST_KEY))?.map((r) => r.id),
      ).toEqual(['rule-1'])
    })

    it('error server per field: tidak mengubah cache, dipetakan ke attr', async () => {
      const { view } = await loaded()

      serve({
        'PATCH /recurring/rule-1': (config) =>
          fieldError(config, 400, [
            { attr: 'dayOfMonth', code: 'scheduleFieldInvalid' },
            { attr: 'startOn', code: 'startOnInPast' },
          ]),
      })

      let error: unknown

      await act(async () => {
        error = await view.result.current.save
          .mutateAsync({
            id: 'rule-1',
            input: { frequency: 'weekly', startOn: '2026-12-01' },
          })
          .catch((reason: unknown) => reason)
      })

      expect(mapRecurringError(error)).toEqual({
        dayOfMonth: errorMessages.scheduleFieldInvalid,
        startOn: errorMessages.startOnInPast,
      })
      expect(requests).toHaveLength(1)
      expect(await kvGet(RECURRING_LIST_KEY)).toEqual([makeRule()])
    })
  })
})
