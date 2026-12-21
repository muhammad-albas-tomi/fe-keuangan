import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'

import { useFetchPaginatedData } from '#/components/core/hooks'
import { getQueryClient } from '#/lib/query'

const mockGet = jest.fn()

jest.mock('#/lib/axios', () => ({
  api: { get: (...args: unknown[]) => mockGet(...args) },
}))

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })

  return ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  )
}

describe('useFetchPaginatedData', () => {
  beforeEach(() => {
    mockGet.mockReset()
    getQueryClient().clear()
  })

  it('fetch data paginated via defaultQueryFn dan memetakan data/meta', async () => {
    mockGet.mockResolvedValueOnce({
      data: {
        data: [
          { id: 1, name: 'Satu' },
          { id: 2, name: 'Dua' },
        ],
        meta: { page: 1, totalPage: 5, totalData: 42 },
      },
    })

    const { result } = renderHook(
      () => useFetchPaginatedData('users', { page: 1, limit: 10 }),
      { wrapper: createWrapper() },
    )

    await waitFor(() => expect(result.current.isPending).toBe(false))

    expect(mockGet).toHaveBeenCalledWith('users?page=1&limit=10', {
      signal: expect.anything(),
    })
    expect(result.current.data).toEqual([
      { id: 1, name: 'Satu' },
      { id: 2, name: 'Dua' },
    ])
    expect(result.current.meta).toEqual({
      page: 1,
      totalPage: 5,
      totalData: 42,
    })
  })

  it('mengembalikan array kosong saat belum ada respons', () => {
    mockGet.mockReturnValueOnce(new Promise(() => undefined))

    const { result } = renderHook(
      () => useFetchPaginatedData('users', { page: 1 }),
      { wrapper: createWrapper() },
    )

    expect(result.current.data).toEqual([])
    expect(result.current.meta).toBeUndefined()
    expect(result.current.isPending).toBe(true)
  })
})
