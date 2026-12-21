import './../db/structured-clone'
import 'fake-indexeddb/auto'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import { deleteDB } from 'idb'
import type { ReactNode } from 'react'

import {
  categoriesQueryKey,
  useArchiveCategory,
  useCategories,
  useSaveCategory,
} from '#/lib/categories/queries'
import { closeDb } from '#/lib/db/database'
import { DB_NAME } from '#/lib/db/schema'
import { getAll, put } from '#/lib/db/stores'

import {
  httpError,
  item,
  list,
  makeCategory,
  networkError,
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

describe('lib/categories/queries', () => {
  afterEach(async () => {
    jest.restoreAllMocks()
    await closeDb()
    await deleteDB(DB_NAME)
  })

  describe('useCategories', () => {
    it('data dari server: tidak baca-saja', async () => {
      const { wrapper } = setup()

      serve({ 'GET /categories': (config) => list(config, [makeCategory()]) })

      const { result } = renderHook(() => useCategories(), { wrapper })

      await waitFor(() => expect(result.current.data?.source).toBe('server'))
      expect(result.current.readOnly).toBe(false)
    })

    it('offline: tetap menjalankan query dari cache IndexedDB dan baca-saja', async () => {
      const { wrapper } = setup()
      const cached = makeCategory({ id: 'lokal' })

      await put('categories', cached)
      jest.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
      serve({ 'GET /categories': (config) => networkError(config) })

      const { result } = renderHook(() => useCategories(), { wrapper })

      await waitFor(() => expect(result.current.data?.source).toBe('cache'))
      expect(result.current.data?.categories).toEqual([cached])
      expect(result.current.readOnly).toBe(true)
    })

    it('koneksi kembali: mengambil ulang dan keluar dari baca-saja', async () => {
      const { wrapper } = setup()
      const fresh = makeCategory({ id: 'server' })
      let offline = true

      await put('categories', makeCategory({ id: 'lokal' }))
      jest.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
      serve({
        'GET /categories': (config) =>
          offline ? networkError(config) : list(config, [fresh]),
      })

      const { result } = renderHook(() => useCategories(), { wrapper })

      await waitFor(() => expect(result.current.data?.source).toBe('cache'))

      offline = false
      setOnline(true)

      await waitFor(() => expect(result.current.data?.source).toBe('server'))
      expect(result.current.data?.categories).toEqual([fresh])
      expect(result.current.readOnly).toBe(false)
    })

    it('jaringan gagal tanpa cache: error (tanpa retry)', async () => {
      const { wrapper } = setup()

      serve({ 'GET /categories': (config) => networkError(config) })

      const { result } = renderHook(() => useCategories(), { wrapper })

      await waitFor(() => expect(result.current.isError).toBe(true))
      expect(requests).toHaveLength(1)
    })
  })

  describe('mutasi', () => {
    async function loaded(
      categories = [makeCategory({ id: 'a', name: 'Makan' })],
    ) {
      const { client, wrapper } = setup()

      serve({
        'GET /categories': (config) => list(config, categories),
        'POST /categories': (config) =>
          item(config, makeCategory({ id: 'b', name: 'Kopi' })),
        'PATCH /categories/a': (config) =>
          item(
            config,
            makeCategory({
              id: 'a',
              name: 'Makan',
              archivedAt: '2026-12-21T04:00:00.000Z',
            }),
          ),
      })

      const view = renderHook(
        () => ({
          categories: useCategories(),
          save: useSaveCategory(),
          archive: useArchiveCategory(),
        }),
        { wrapper },
      )

      await waitFor(() =>
        expect(view.result.current.categories.data).toBeDefined(),
      )

      return { client, view }
    }

    it('simpan baru: masuk ke cache query dan IndexedDB tanpa GET ulang', async () => {
      const { client, view } = await loaded()

      await act(async () => {
        await view.result.current.save.mutateAsync({
          input: { name: 'Kopi', kind: 'flexible', monthlyLimit: null },
        })
      })

      const snapshot = client.getQueryData<{
        categories: Array<{ id: string }>
      }>(categoriesQueryKey)

      expect(snapshot?.categories.map((c) => c.id)).toEqual(['a', 'b'])
      expect((await getAll('categories')).map((c) => c.id)).toContain('b')
      expect(requests.filter((r) => r.method === 'get')).toHaveLength(1)
    })

    it('arsip: memperbarui kategori yang ada', async () => {
      const { client, view } = await loaded()

      await act(async () => {
        await view.result.current.archive.mutateAsync({
          id: 'a',
          archived: true,
        })
      })

      const snapshot = client.getQueryData<{
        categories: Array<{ archivedAt: string | null }>
      }>(categoriesQueryKey)

      expect(snapshot?.categories).toHaveLength(1)
      expect(snapshot?.categories[0].archivedAt).not.toBeNull()
    })

    it('gagal saat offline: error tampil dan cache tidak berubah', async () => {
      const { client, view } = await loaded()

      serve({
        'PATCH /categories/a': (config) => networkError(config),
      })

      await act(async () => {
        await expect(
          view.result.current.save.mutateAsync({
            id: 'a',
            input: { name: 'Baru' },
          }),
        ).rejects.toMatchObject({ type: 'network_error' })
      })

      expect(
        client.getQueryData<{ categories: Array<{ name: string }> }>(
          categoriesQueryKey,
        )?.categories[0].name,
      ).toBe('Makan')
    })

    it('409 diteruskan ke pemanggil', async () => {
      const { view } = await loaded()

      serve({
        'POST /categories': (config) =>
          httpError(config, 409, ['categoryNameTaken']),
      })

      await act(async () => {
        await expect(
          view.result.current.save.mutateAsync({
            input: { name: 'Makan', kind: 'fixed', monthlyLimit: null },
          }),
        ).rejects.toMatchObject({ status: 409 })
      })
    })
  })
})
