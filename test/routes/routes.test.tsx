import { RouterProvider, createMemoryHistory } from '@tanstack/react-router'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'

import { NETWORK_ERROR_MESSAGE } from '#/lib/auth'
import type { RefreshResult } from '#/lib/auth'
import { authStore, defaultInitState } from '#/lib/auth/store'
import type { SessionStatus } from '#/lib/auth/store'
import { getPinStatus } from '#/lib/lock/pin'
import { defaultLockState, lockStore } from '#/lib/lock/store'
import { getRouter } from '#/router'

import { makeSession } from '../lib/auth/fixtures'

// Gerbang kunci diuji di test/routes/lock-gate.test.tsx dengan IndexedDB
// sungguhan; di sini PIN dianggap sudah ada dan layar sudah terbuka.
jest.mock('#/lib/lock/pin', () => ({
  ...jest.requireActual<object>('#/lib/lock/pin'),
  getPinStatus: jest.fn(),
}))

const mockLoginAction = jest.fn()
const mockRefreshSession = jest.fn<Promise<RefreshResult>, []>()

jest.mock('#/lib/auth', () => ({
  ...jest.requireActual<object>('#/lib/auth'),
  loginAction: (...args: Array<unknown>) => mockLoginAction(...args),
  refreshSession: () => mockRefreshSession(),
}))
jest.mock('@sentry/react', () => ({ captureException: jest.fn() }))
jest.mock('@tanstack/react-router-devtools', () => ({
  TanStackRouterDevtoolsPanel: () => null,
}))

const EMPTY_STATE = 'Batas harian tampil setelah anggaran bulanan diisi.'

function setStatus(status: SessionStatus) {
  if (status === 'authenticated') {
    authStore.getState().setSession(makeSession('access'))
  } else {
    authStore.setState({ ...defaultInitState, status })
  }
}

/** Refresh tiruan yang ikut memperbarui store seperti aslinya. */
function refreshResolves(result: RefreshResult) {
  mockRefreshSession.mockImplementation(async () => {
    setStatus(result)

    return result
  })
}

async function renderAt(path: string) {
  const router = getRouter()
  router.update({
    history: createMemoryHistory({ initialEntries: [path] }),
  })
  await act(async () => {
    render(<RouterProvider router={router} />)
  })

  return router
}

async function submitLogin(identifier: string, password: string) {
  await act(async () => {
    fireEvent.change(screen.getByTestId('identifier-input'), {
      target: { value: identifier },
    })
    fireEvent.change(screen.getByTestId('password-input'), {
      target: { value: password },
    })
  })
  await act(async () => {
    fireEvent.click(screen.getByTestId('submit-button'))
  })
}

describe('routes', () => {
  beforeEach(() => {
    authStore.setState(defaultInitState)
    lockStore.setState({ ...defaultLockState, locked: false })
    jest
      .mocked(getPinStatus)
      .mockResolvedValue({ configured: true, failedAttempts: 0, locked: false })
    mockLoginAction.mockReset()
    mockRefreshSession.mockReset()
  })

  describe('guard (authenticated)', () => {
    it('status unknown memanggil refresh; berhasil → Beranda di AppShell', async () => {
      refreshResolves('authenticated')

      await renderAt('/')

      await waitFor(() => {
        expect(screen.getByText(EMPTY_STATE)).toBeInTheDocument()
      })
      expect(mockRefreshSession).toHaveBeenCalledTimes(1)
      expect(screen.getByTestId('app-shell')).toContainElement(
        screen.getByText(EMPTY_STATE),
      )
      expect(screen.getByRole('heading', { name: 'Beranda' })).toBeVisible()
      expect(
        screen.getByRole('navigation', { name: 'Navigasi utama' }),
      ).toBeInTheDocument()
      expect(screen.getByTestId('devtools')).toBeInTheDocument()
    })

    it('refresh ditolak (401) → /sign-in?redirect=<tujuan>', async () => {
      refreshResolves('anonymous')

      const router = await renderAt('/?aksi=catat')

      await waitFor(() => {
        expect(screen.getByTestId('identifier-input')).toBeInTheDocument()
      })
      expect(router.state.location.pathname).toBe('/sign-in')
      expect(router.state.location.search).toEqual({
        redirect: '/?aksi=catat',
      })
    })

    it('refresh gagal karena jaringan → /sign-in?offline=1 dengan pesan', async () => {
      refreshResolves('offline')

      const router = await renderAt('/')

      await waitFor(() => {
        expect(screen.getByRole('status')).toHaveTextContent(
          NETWORK_ERROR_MESSAGE,
        )
      })
      expect(router.state.location.search).toEqual({ offline: 1 })
      expect(router.state.location.href).toBe('/sign-in?offline=1')
    })

    it('sudah authenticated: tanpa refresh', async () => {
      setStatus('authenticated')

      await renderAt('/')

      expect(screen.getByText(EMPTY_STATE)).toBeInTheDocument()
      expect(mockRefreshSession).not.toHaveBeenCalled()
    })

    it('anonymous (sudah keluar): langsung ke /sign-in tanpa refresh', async () => {
      setStatus('anonymous')

      await renderAt('/')

      await waitFor(() => {
        expect(screen.getByTestId('identifier-input')).toBeInTheDocument()
      })
      expect(mockRefreshSession).not.toHaveBeenCalled()
    })

    it('offline: dicoba refresh lagi', async () => {
      setStatus('offline')
      refreshResolves('authenticated')

      await renderAt('/')

      await waitFor(() => {
        expect(screen.getByText(EMPTY_STATE)).toBeInTheDocument()
      })
      expect(mockRefreshSession).toHaveBeenCalledTimes(1)
    })
  })

  describe('guard (auth)', () => {
    it('status unknown + cookie refresh valid → diarahkan ke /', async () => {
      refreshResolves('authenticated')

      await renderAt('/sign-in')

      await waitFor(() => {
        expect(screen.getByText(EMPTY_STATE)).toBeInTheDocument()
      })
      expect(mockRefreshSession).toHaveBeenCalledTimes(1)
    })

    it('sudah authenticated → diarahkan ke / tanpa refresh', async () => {
      setStatus('authenticated')

      await renderAt('/sign-in')

      await waitFor(() => {
        expect(screen.getByText(EMPTY_STATE)).toBeInTheDocument()
      })
      expect(mockRefreshSession).not.toHaveBeenCalled()
    })

    it('tanpa sesi melihat form masuk dengan field identifier', async () => {
      refreshResolves('anonymous')

      await renderAt('/sign-in')

      expect(screen.getByLabelText('Email atau username')).toBeInTheDocument()
      expect(screen.getByTestId('password-input')).toBeInTheDocument()
      expect(screen.getByTestId('submit-button')).toBeDisabled()
      expect(screen.queryByRole('status')).not.toBeInTheDocument()
    })
  })

  describe('halaman sign-in', () => {
    beforeEach(() => {
      setStatus('anonymous')
    })

    it('sukses: loginAction({identifier, password}) lalu ke redirect', async () => {
      mockLoginAction.mockImplementation(async () => {
        setStatus('authenticated')

        return { ok: true, data: makeSession('access').user }
      })

      const router = await renderAt('/sign-in?redirect=%2F%3Faksi%3Dcatat')
      await submitLogin('budi@example.com', 'rahasia')

      expect(mockLoginAction).toHaveBeenCalledWith({
        identifier: 'budi@example.com',
        password: 'rahasia',
      })
      await waitFor(() => {
        expect(screen.getByText(EMPTY_STATE)).toBeInTheDocument()
      })
      expect(router.state.location.href).toBe('/?aksi=catat')
    })

    it.each(['//evil.example', '/\\evil.example', 'https://evil.example'])(
      'redirect eksternal %s diabaikan (ke /)',
      async (target) => {
        mockLoginAction.mockImplementation(async () => {
          setStatus('authenticated')

          return { ok: true, data: makeSession('access').user }
        })

        const router = await renderAt(
          `/sign-in?redirect=${encodeURIComponent(target)}`,
        )
        expect(router.state.location.search).toEqual({})
        await submitLogin('budi', 'rahasia')

        await waitFor(() => {
          expect(router.state.location.href).toBe('/')
        })
      },
    )

    it('gagal: menampilkan pesan dari aksi', async () => {
      mockLoginAction.mockResolvedValueOnce({
        ok: false,
        message: 'Email/username atau kata sandi salah.',
      })

      await renderAt('/sign-in')
      await submitLogin('budi', 'salah')

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Email/username atau kata sandi salah.',
      )
    })
  })

  it('path tidak dikenal menampilkan NotFound', async () => {
    await renderAt('/tidak-ada')

    expect(
      screen.getByRole('heading', { name: 'Not Found' }),
    ).toBeInTheDocument()
  })
})
