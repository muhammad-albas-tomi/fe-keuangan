import './../db/structured-clone'
import 'fake-indexeddb/auto'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import { deleteDB } from 'idb'
import type { ReactNode } from 'react'

import {
  budgetQueryKey,
  useBudget,
  useMoveAllocation,
  useSaveBudget,
  useSetAllocation,
} from '#/lib/budgets/queries'
import type { BudgetSnapshot } from '#/lib/budgets/api'
import { closeDb } from '#/lib/db/database'
import { BUDGET_CURRENT_KEY, DB_NAME } from '#/lib/db/schema'
import { kvGet, kvSet } from '#/lib/db/stores'

import { item, makeBudget, networkError, requests, serve } from './fixtures'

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

describe('lib/budgets/queries', () => {
  afterEach(async () => {
    jest.restoreAllMocks()
    await closeDb()
    await deleteDB(DB_NAME)
  })

  describe('useBudget', () => {
    it('server: tampil, tidak baca-saja, dan ditulis ke kv', async () => {
      const { wrapper } = setup()
      const budget = makeBudget()

      serve({ 'GET /budgets/current': (config) => item(config, budget) })

      const { result } = renderHook(() => useBudget(), { wrapper })

      await waitFor(() => expect(result.current.data?.source).toBe('server'))
      expect(result.current.data?.budget).toEqual(budget)
      expect(result.current.readOnly).toBe(false)
      expect(await kvGet(BUDGET_CURRENT_KEY)).toEqual(budget)
    })

    it('belum ada anggaran (data null) sah dan tersimpan sebagai null', async () => {
      const { wrapper } = setup()

      serve({ 'GET /budgets/current': (config) => item(config, null) })

      const { result } = renderHook(() => useBudget(), { wrapper })

      await waitFor(() => expect(result.current.data?.source).toBe('server'))
      expect(result.current.data?.budget).toBeNull()
      expect(await kvGet(BUDGET_CURRENT_KEY)).toBeNull()
    })

    it('offline: dibaca dari kv, baca-saja', async () => {
      const { wrapper } = setup()
      const cached = makeBudget({ id: 'lokal' })

      await kvSet(BUDGET_CURRENT_KEY, cached)
      jest.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
      serve({ 'GET /budgets/current': (config) => networkError(config) })

      const { result } = renderHook(() => useBudget(), { wrapper })

      await waitFor(() => expect(result.current.data?.source).toBe('cache'))
      expect(result.current.data?.budget).toEqual(cached)
      expect(result.current.readOnly).toBe(true)
    })

    it('offline dengan cache null (pengguna belum punya anggaran): null dari cache', async () => {
      const { wrapper } = setup()

      await kvSet(BUDGET_CURRENT_KEY, null)
      jest.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
      serve({ 'GET /budgets/current': (config) => networkError(config) })

      const { result } = renderHook(() => useBudget(), { wrapper })

      await waitFor(() => expect(result.current.data?.source).toBe('cache'))
      expect(result.current.data?.budget).toBeNull()
    })

    it('offline tanpa cache sama sekali: error tanpa retry', async () => {
      const { wrapper } = setup()

      jest.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
      serve({ 'GET /budgets/current': (config) => networkError(config) })

      const { result } = renderHook(() => useBudget(), { wrapper })

      await waitFor(() => expect(result.current.isError).toBe(true))
      expect(requests).toHaveLength(1)
    })

    it('koneksi kembali: mengambil ulang dan keluar dari baca-saja', async () => {
      const { wrapper } = setup()
      const fresh = makeBudget({ id: 'server' })
      let offline = true

      await kvSet(BUDGET_CURRENT_KEY, makeBudget({ id: 'lokal' }))
      jest.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
      serve({
        'GET /budgets/current': (config) =>
          offline ? networkError(config) : item(config, fresh),
      })

      const { result } = renderHook(() => useBudget(), { wrapper })

      await waitFor(() => expect(result.current.data?.source).toBe('cache'))

      offline = false
      setOnline(true)

      await waitFor(() => expect(result.current.data?.source).toBe('server'))
      expect(result.current.data?.budget).toEqual(fresh)
      expect(result.current.readOnly).toBe(false)
    })
  })

  describe('mutasi', () => {
    async function loaded() {
      const { client, wrapper } = setup()

      serve({
        'GET /budgets/current': (config) => item(config, makeBudget()),
        'PUT /budgets/current': (config) =>
          item(config, makeBudget({ income: 9_000_000 })),
        'PUT /budgets/current/allocations/cat-1': (config) =>
          item(
            config,
            makeBudget({
              allocations: [{ categoryId: 'cat-1', amount: 800_000 }],
            }),
          ),
        'POST /budgets/current/allocations/move': (config) =>
          item(
            config,
            makeBudget({
              allocations: [{ categoryId: 'cat-2', amount: 100_000 }],
            }),
          ),
      })

      const view = renderHook(
        () => ({
          budget: useBudget(),
          save: useSaveBudget(),
          allocate: useSetAllocation(),
          move: useMoveAllocation(),
        }),
        { wrapper },
      )

      await waitFor(() => expect(view.result.current.budget.data).toBeDefined())

      return { client, view }
    }

    it('simpan anggaran: kirim body apa adanya, cache query dan kv diganti tanpa GET ulang', async () => {
      const { client, view } = await loaded()

      await act(async () => {
        await view.result.current.save.mutateAsync({ income: 9_000_000 })
      })

      const put = requests.find((r) => r.method === 'put')

      expect(JSON.parse(put?.data as string)).toEqual({ income: 9_000_000 })
      expect(
        client.getQueryData<BudgetSnapshot>(budgetQueryKey)?.budget?.income,
      ).toBe(9_000_000)
      expect(
        (await kvGet<{ income: number }>(BUDGET_CURRENT_KEY))?.income,
      ).toBe(9_000_000)
      expect(requests.filter((r) => r.method === 'get')).toHaveLength(1)
    })

    it('jatah: null dikirim untuk menghapus jatah', async () => {
      const { client, view } = await loaded()

      await act(async () => {
        await view.result.current.allocate.mutateAsync({
          categoryId: 'cat-1',
          amount: 800_000,
        })
      })

      expect(
        client.getQueryData<BudgetSnapshot>(budgetQueryKey)?.budget
          ?.allocations,
      ).toEqual([{ categoryId: 'cat-1', amount: 800_000 }])

      serve({
        'PUT /budgets/current/allocations/cat-1': (config) =>
          item(config, makeBudget()),
      })

      await act(async () => {
        await view.result.current.allocate.mutateAsync({
          categoryId: 'cat-1',
          amount: null,
        })
      })

      expect(JSON.parse(requests[0].data as string)).toEqual({ amount: null })
    })

    it('pindah jatah: respons penuh menggantikan cache', async () => {
      const { client, view } = await loaded()

      await act(async () => {
        await view.result.current.move.mutateAsync({
          fromCategoryId: 'cat-1',
          toCategoryId: 'cat-2',
          amount: 100_000,
        })
      })

      expect(
        client.getQueryData<BudgetSnapshot>(budgetQueryKey)?.budget
          ?.allocations,
      ).toEqual([{ categoryId: 'cat-2', amount: 100_000 }])
    })

    it('gagal saat offline: error diteruskan dan cache tidak berubah', async () => {
      const { client, view } = await loaded()

      serve({ 'PUT /budgets/current': (config) => networkError(config) })

      await act(async () => {
        await expect(
          view.result.current.save.mutateAsync({ income: 1 }),
        ).rejects.toMatchObject({ type: 'network_error' })
      })

      expect(
        client.getQueryData<BudgetSnapshot>(budgetQueryKey)?.budget?.income,
      ).toBe(8_000_000)
      expect(
        (await kvGet<{ income: number }>(BUDGET_CURRENT_KEY))?.income,
      ).toBe(8_000_000)
    })
  })
})
