import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'

import { useCurrentUser } from '#/lib/auth/queries'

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

describe('useCurrentUser', () => {
  beforeEach(() => {
    mockGet.mockReset()
  })

  it('fetch auths/me dan mengembalikan data user', async () => {
    mockGet.mockResolvedValueOnce({
      data: {
        data: {
          id: 1,
          username: 'budi',
          email: null,
          fullName: 'Budi',
          role: 'superadmin',
          isActive: true,
        },
      },
    })

    const { result } = renderHook(() => useCurrentUser(), {
      wrapper: createWrapper(),
    })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))

    expect(mockGet).toHaveBeenCalledWith(
      'auths/me',
      expect.objectContaining({ signal: expect.anything() }),
    )
    expect(result.current.data).toMatchObject({
      id: 1,
      username: 'budi',
      role: 'superadmin',
    })
  })

  it('enabled false tidak men-fetch', () => {
    renderHook(() => useCurrentUser({ enabled: false }), {
      wrapper: createWrapper(),
    })

    expect(mockGet).not.toHaveBeenCalled()
  })

  it('query gagal tidak di-retry', async () => {
    mockGet.mockRejectedValueOnce(new Error('gagal'))

    const { result } = renderHook(() => useCurrentUser(), {
      wrapper: createWrapper(),
    })

    await waitFor(() => expect(result.current.isError).toBe(true))

    expect(mockGet).toHaveBeenCalledTimes(1)
  })
})
