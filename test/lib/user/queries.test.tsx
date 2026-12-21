import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'

import { useUsers } from '#/lib/user/queries'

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

describe('lib/user/queries', () => {
  beforeEach(() => {
    mockGet.mockReset()
  })

  it('useUsers fetch /users dengan params pagination & search', async () => {
    mockGet.mockResolvedValueOnce({
      data: {
        data: [
          {
            id: 1,
            createdAt: '2026-01-01',
            username: 'budi',
            email: 'budi@x.io',
            fullName: 'Budi',
            nrp: null,
            role: 'superadmin',
            isActive: true,
            region: { id: 1, name: 'Jakarta' },
          },
        ],
        meta: { page: 1, totalPage: 1, totalData: 1 },
      },
    })

    const { result } = renderHook(
      () => useUsers({ page: 1, limit: 10, search: 'budi' }),
      { wrapper: createWrapper() },
    )

    await waitFor(() => expect(result.current.isSuccess).toBe(true))

    expect(mockGet).toHaveBeenCalledWith('/users?page=1&limit=10&search=budi', {
      signal: expect.anything(),
    })
    expect(result.current.data?.data[0]).toMatchObject({
      username: 'budi',
      role: 'superadmin',
    })
    expect(result.current.data?.meta.totalData).toBe(1)
  })

  it('userQueries.list/detail membentuk queryKey konvensi e-boss', () => {
    const { userQueries } = jest.requireActual('#/lib/user/queries')

    expect(userQueries.list({ page: 1, search: 'x' })).toEqual({
      queryKey: [['api', 'users', { page: 1, search: 'x' }]],
    })

    expect(userQueries.detail(5)).toMatchObject({
      enabled: true,
      queryKey: [['api', 'users', 5]],
    })
    expect(userQueries.detail(undefined)).toMatchObject({ enabled: false })
  })
})
