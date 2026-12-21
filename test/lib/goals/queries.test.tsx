import './../db/structured-clone'
import 'fake-indexeddb/auto'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import { deleteDB } from 'idb'
import type { ReactNode } from 'react'

import { budgetQueryKey } from '#/lib/budgets/queries'
import { closeDb } from '#/lib/db/database'
import { DB_NAME } from '#/lib/db/schema'
import { getAll, put } from '#/lib/db/stores'
import type { GoalsSnapshot } from '#/lib/goals/api'
import {
  goalsQueryKey,
  useArchiveGoal,
  useDeleteGoal,
  useGoals,
  useSaveGoal,
} from '#/lib/goals/queries'

import { ok } from '../auth/fixtures'
import { item, list, makeGoal, networkError, requests, serve } from './fixtures'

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

describe('lib/goals/queries', () => {
  afterEach(async () => {
    jest.restoreAllMocks()
    await closeDb()
    await deleteDB(DB_NAME)
  })

  describe('useGoals', () => {
    it('server: semua status diambil sekali tanpa paginasi, tidak baca-saja', async () => {
      const { wrapper } = setup()
      const goals = [makeGoal()]

      serve({ 'GET /goals': (config) => list(config, goals) })

      const { result } = renderHook(() => useGoals(), { wrapper })

      await waitFor(() => expect(result.current.data?.source).toBe('server'))
      expect(requests[0].params).toEqual({ status: 'all', isPaginate: false })
      expect(result.current.data?.goals).toEqual(goals)
      expect(result.current.readOnly).toBe(false)
      expect(await getAll('goals')).toEqual(goals)
    })

    it('offline: dari IndexedDB, baca-saja', async () => {
      const { wrapper } = setup()
      const cached = makeGoal({ id: 'lokal' })

      await put('goals', cached)
      jest.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
      serve({ 'GET /goals': (config) => networkError(config) })

      const { result } = renderHook(() => useGoals(), { wrapper })

      await waitFor(() => expect(result.current.data?.source).toBe('cache'))
      expect(result.current.data?.goals).toEqual([cached])
      expect(result.current.readOnly).toBe(true)
    })

    it('jaringan gagal tanpa cache: error tanpa retry', async () => {
      const { wrapper } = setup()

      serve({ 'GET /goals': (config) => networkError(config) })

      const { result } = renderHook(() => useGoals(), { wrapper })

      await waitFor(() => expect(result.current.isError).toBe(true))
      expect(requests).toHaveLength(1)
    })

    it('koneksi kembali: mengambil ulang', async () => {
      const { wrapper } = setup()
      const fresh = makeGoal({ id: 'server' })
      let offline = true

      await put('goals', makeGoal({ id: 'lokal' }))
      jest.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
      serve({
        'GET /goals': (config) =>
          offline ? networkError(config) : list(config, [fresh]),
      })

      const { result } = renderHook(() => useGoals(), { wrapper })

      await waitFor(() => expect(result.current.data?.source).toBe('cache'))

      offline = false
      setOnline(true)

      await waitFor(() => expect(result.current.data?.source).toBe('server'))
      expect(result.current.data?.goals).toEqual([fresh])
    })
  })

  describe('mutasi', () => {
    async function loaded(initial = [makeGoal({ id: 'a' })]) {
      const { client, wrapper } = setup()
      let server = initial

      serve({
        'GET /goals': (config) => list(config, server),
        'GET /budgets/current': (config) => item(config, null),
        'POST /goals': (config) => {
          const created = makeGoal({ id: 'b', isPrimary: false })

          server = [...server, created]

          return item(config, created)
        },
        'PATCH /goals/a': (config) => {
          // Utama diarsipkan: yang tertua berikutnya dinaikkan server.
          server = [
            makeGoal({
              id: 'a',
              isPrimary: false,
              archivedAt: '2026-12-01T00:00:00.000Z',
            }),
            makeGoal({ id: 'b', isPrimary: true }),
          ]

          return item(config, server[0])
        },
        'DELETE /goals/a': (config) => {
          server = [makeGoal({ id: 'b', isPrimary: true })]

          return ok(config, undefined, 204)
        },
      })

      const view = renderHook(
        () => ({
          goals: useGoals(),
          save: useSaveGoal(),
          archive: useArchiveGoal(),
          remove: useDeleteGoal(),
        }),
        { wrapper },
      )

      await waitFor(() => expect(view.result.current.goals.data).toBeDefined())
      // Query anggaran harus ada agar invalidasi terlihat.
      await client.prefetchQuery({
        queryKey: budgetQueryKey,
        queryFn: () => ({ budget: null, source: 'server' }),
      })

      return { client, view, getServer: () => server }
    }

    function ids(client: QueryClient) {
      return client
        .getQueryData<GoalsSnapshot>(goalsQueryKey)
        ?.goals.map((g) => g.id)
    }

    it('buat: masuk ke IndexedDB dan cache; daftar dan anggaran diambil ulang', async () => {
      const { client, view } = await loaded()

      await act(async () => {
        await view.result.current.save.mutateAsync({
          input: {
            type: 'savings',
            name: 'Liburan',
            targetAmount: 1_000_000,
            deadline: '2027-06-30',
          },
        })
      })

      expect(ids(client)).toEqual(['a', 'b'])
      expect((await getAll('goals')).map((g) => g.id).sort()).toEqual([
        'a',
        'b',
      ])
      expect(
        requests.filter((r) => r.url === '/goals' && r.method === 'get'),
      ).toHaveLength(2)
      expect(client.getQueryState(budgetQueryKey)?.isInvalidated).toBe(true)
    })

    it('ubah: PATCH ke id yang benar', async () => {
      const { view } = await loaded()

      await act(async () => {
        await view.result.current.save.mutateAsync({
          id: 'a',
          input: { name: 'Baru' },
        })
      })

      const patch = requests.find((r) => r.method === 'patch')

      expect(patch?.url).toBe('/goals/a')
      expect(JSON.parse(patch?.data as string)).toEqual({ name: 'Baru' })
    })

    it('arsip utama: target lain naik jadi utama lewat refetch', async () => {
      const { client, view } = await loaded([
        makeGoal({ id: 'a' }),
        makeGoal({ id: 'b', isPrimary: false }),
      ])

      await act(async () => {
        await view.result.current.archive.mutateAsync({
          id: 'a',
          archived: true,
        })
      })

      await waitFor(() => {
        const goals = client.getQueryData<GoalsSnapshot>(goalsQueryKey)?.goals

        expect(goals?.find((g) => g.id === 'b')?.isPrimary).toBe(true)
        expect(goals?.find((g) => g.id === 'a')?.archivedAt).not.toBeNull()
      })
      expect(
        JSON.parse(requests.find((r) => r.method === 'patch')?.data as string),
      ).toEqual({ archived: true })
    })

    it('hapus: baris hilang dari IndexedDB dan cache, yang lain naik utama', async () => {
      const { client, view } = await loaded([
        makeGoal({ id: 'a' }),
        makeGoal({ id: 'b', isPrimary: false }),
      ])

      await act(async () => {
        await view.result.current.remove.mutateAsync('a')
      })

      await waitFor(() => expect(ids(client)).toEqual(['b']))
      expect((await getAll('goals')).map((g) => g.id)).toEqual(['b'])
      expect(
        client.getQueryData<GoalsSnapshot>(goalsQueryKey)?.goals[0].isPrimary,
      ).toBe(true)
    })

    it('gagal saat offline: error diteruskan, cache tidak berubah', async () => {
      const { client, view } = await loaded()

      serve({ 'DELETE /goals/a': (config) => networkError(config) })

      await act(async () => {
        await expect(
          view.result.current.remove.mutateAsync('a'),
        ).rejects.toMatchObject({ type: 'network_error' })
      })

      expect(ids(client)).toEqual(['a'])
      expect((await getAll('goals')).map((g) => g.id)).toEqual(['a'])
    })
  })
})
