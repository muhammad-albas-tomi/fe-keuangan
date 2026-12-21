import { RouterProvider, createMemoryHistory } from '@tanstack/react-router'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'

import { authConfig } from '#/config/auth'
import { defaultInitState } from '#/lib/auth/store'
import { getRouter } from '#/router'

const mockLoginAction = jest.fn()

jest.mock('#/lib/auth', () => ({
  loginAction: (...args: unknown[]) => mockLoginAction(...args),
}))
jest.mock('@sentry/react', () => ({ captureException: jest.fn() }))
jest.mock('@tanstack/react-router-devtools', () => ({
  TanStackRouterDevtoolsPanel: () => null,
}))

const COOKIE_NAME = authConfig.cookie.name

function setAuthCookie(accessToken: string | null) {
  document.cookie = `${COOKIE_NAME}=${btoa(
    JSON.stringify({ data: { ...defaultInitState, accessToken } }),
  )}; path=/; max-age=60`
}

function clearAuthCookie() {
  document.cookie = `${COOKIE_NAME}=; path=/; max-age=0`
}

async function renderAt(path: string) {
  const router = getRouter()
  router.update({
    history: createMemoryHistory({ initialEntries: [path] }),
  })
  await act(async () => {
    render(<RouterProvider router={router} />)
  })
}

describe('routes', () => {
  beforeEach(() => {
    clearAuthCookie()
    mockLoginAction.mockReset()
  })

  describe('guard (authenticated)', () => {
    it('pengunjung tanpa sesi diarahkan ke /sign-in', async () => {
      await renderAt('/')

      await waitFor(() => {
        expect(screen.getByRole('heading', { name: 'Sign In' }))
      })
    })

    it('pengunjung bersesi melihat konten Home dan devtools', async () => {
      setAuthCookie('token')

      await renderAt('/')

      expect(screen.getByText(/Lorem ipsum/)).toBeInTheDocument()
      expect(screen.getByTestId('devtools')).toBeInTheDocument()
    })
  })

  describe('guard (auth)', () => {
    it('pengunjung bersesi yang buka /sign-in diarahkan ke /', async () => {
      setAuthCookie('token')

      await renderAt('/sign-in')

      await waitFor(() => {
        expect(screen.getByText(/Lorem ipsum/)).toBeInTheDocument()
      })
    })

    it('pengunjung tanpa sesi melihat form login', async () => {
      await renderAt('/sign-in')

      expect(
        screen.getByRole('heading', { name: 'Sign In' }),
      ).toBeInTheDocument()
      expect(screen.getByTestId('username-input')).toBeInTheDocument()
      expect(screen.getByTestId('password-input')).toBeInTheDocument()
      expect(screen.getByTestId('submit-button')).toBeDisabled()
    })
  })

  describe('halaman sign-in', () => {
    it('submit sukses menavigasi ke /', async () => {
      mockLoginAction.mockImplementation(async () => {
        // loginAction asli menulis cookie sesi sebelum navigasi.
        setAuthCookie('access')

        return {
          ok: true,
          message: null,
          data: { ...defaultInitState, accessToken: 'access' },
        }
      })

      await renderAt('/sign-in')

      await act(async () => {
        fireEvent.change(screen.getByTestId('username-input'), {
          target: { value: 'budi' },
        })
        fireEvent.change(screen.getByTestId('password-input'), {
          target: { value: 'rahasia' },
        })
      })
      await act(async () => {
        fireEvent.click(screen.getByTestId('submit-button'))
      })

      expect(mockLoginAction).toHaveBeenCalledWith({
        username: 'budi',
        password: 'rahasia',
      })
      await waitFor(() => {
        expect(screen.getByText(/Lorem ipsum/)).toBeInTheDocument()
      })
    })

    it('submit gagal menampilkan pesan error', async () => {
      mockLoginAction.mockResolvedValueOnce({
        ok: false,
        message: ['Kredensial tidak valid.'],
        data: null,
      })

      await renderAt('/sign-in')

      await act(async () => {
        fireEvent.change(screen.getByTestId('username-input'), {
          target: { value: 'budi' },
        })
        fireEvent.change(screen.getByTestId('password-input'), {
          target: { value: 'salah' },
        })
      })
      await act(async () => {
        fireEvent.click(screen.getByTestId('submit-button'))
      })

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Kredensial tidak valid.',
      )
    })

    it('respons is2Fa menampilkan pesan dua faktor', async () => {
      mockLoginAction.mockResolvedValueOnce({
        ok: true,
        message: null,
        data: { ...defaultInitState, is2Fa: true, tempToken: 'tmp' },
      })

      await renderAt('/sign-in')

      await act(async () => {
        fireEvent.change(screen.getByTestId('username-input'), {
          target: { value: 'budi' },
        })
        fireEvent.change(screen.getByTestId('password-input'), {
          target: { value: 'rahasia' },
        })
      })
      await act(async () => {
        fireEvent.click(screen.getByTestId('submit-button'))
      })

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Autentikasi dua faktor diperlukan',
      )
    })

    it('message non-array tetap tampil', async () => {
      mockLoginAction.mockResolvedValueOnce({
        ok: false,
        message: 'Server sedang down',
        data: null,
      })

      await renderAt('/sign-in')

      await act(async () => {
        fireEvent.change(screen.getByTestId('username-input'), {
          target: { value: 'budi' },
        })
        fireEvent.change(screen.getByTestId('password-input'), {
          target: { value: 'x' },
        })
      })
      await act(async () => {
        fireEvent.click(screen.getByTestId('submit-button'))
      })

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Server sedang down',
      )
    })
  })

  it('tombol Click Me melempar error', async () => {
    setAuthCookie('token')

    await renderAt('/')
    const onError = jest.fn((event: ErrorEvent) => event.preventDefault())
    window.addEventListener('error', onError)
    // jsdom melaporkan error handler lewat console.error
    const consoleError = jest
      .spyOn(console, 'error')
      .mockImplementation(() => undefined)

    fireEvent.click(screen.getByRole('button', { name: 'Click Me' }))

    expect(onError).toHaveBeenCalledTimes(1)
    expect(onError.mock.calls[0]?.[0].error).toEqual(new Error('oops!'))
    window.removeEventListener('error', onError)
    consoleError.mockRestore()
  })

  it('path tidak dikenal menampilkan NotFound', async () => {
    await renderAt('/tidak-ada')

    expect(
      screen.getByRole('heading', { name: 'Not Found' }),
    ).toBeInTheDocument()
  })
})
