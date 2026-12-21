import { QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider, createMemoryHistory } from '@tanstack/react-router'
import { act, render, screen, waitFor } from '@testing-library/react'

import { authConfig } from '#/config/auth'
import { defaultInitState } from '#/lib/auth/store'
import { getQueryClient } from '#/lib/query'
import { getRouter } from '#/router'

jest.mock('@sentry/react', () => ({ captureException: jest.fn() }))
jest.mock('@tanstack/react-router-devtools', () => ({
  TanStackRouterDevtoolsPanel: () => null,
}))

const mockGet = jest.fn()

jest.mock('#/lib/axios', () => ({
  api: { get: (...args: unknown[]) => mockGet(...args) },
  navigation: { toSignIn: jest.fn() },
}))

function setAuthCookie(accessToken: string | null) {
  document.cookie = `${authConfig.cookie.name}=${btoa(
    JSON.stringify({ data: { ...defaultInitState, accessToken } }),
  )}; path=/; max-age=60`
}

function clearAuthCookie() {
  document.cookie = `${authConfig.cookie.name}=; path=/; max-age=0`
}

const users = Array.from({ length: 3 }, (_, i) => ({
  id: i + 1,
  createdAt: '2026-01-01',
  username: `user${i + 1}`,
  email: null,
  fullName: `User ${i + 1}`,
  nrp: null,
  role: i === 0 ? 'superadmin' : 'operator',
  isActive: true,
}))

describe('route /users', () => {
  beforeEach(() => {
    clearAuthCookie()
    mockGet.mockReset()
    getQueryClient().clear()
    mockGet.mockResolvedValue({
      data: { data: users, meta: { page: 1, totalPage: 1, totalData: 3 } },
    })
  })

  function renderUsersRoute() {
    const router = getRouter()
    router.update({
      history: createMemoryHistory({ initialEntries: ['/users'] }),
    })
    return act(async () => {
      render(
        <QueryClientProvider client={getQueryClient()}>
          <RouterProvider router={router} />
        </QueryClientProvider>,
      )
    })
  }

  it('tanpa sesi diarahkan ke /sign-in', async () => {
    await renderUsersRoute()

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Sign In' }))
    })
  })

  it('merender tabel users dari API e-boss', async () => {
    setAuthCookie('token')

    await renderUsersRoute()

    expect(
      await screen.findByRole('heading', { name: 'Manajemen Users' }),
    ).toBeInTheDocument()

    await waitFor(() => {
      expect(mockGet).toHaveBeenCalledWith(
        'users?page=1&limit=10&orderBy=id%3ADESC&search=',
        expect.anything(),
      )
    })

    expect(await screen.findByText('User 1')).toBeInTheDocument()
    expect(screen.getByText('Superadmin')).toBeInTheDocument()
    expect(screen.getAllByText('Operator Wilayah')).toHaveLength(2)
    expect(screen.getByText('dari 3 hasil')).toBeInTheDocument()
  })
})
