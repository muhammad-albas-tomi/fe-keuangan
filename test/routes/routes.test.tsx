import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider, createMemoryHistory } from '@tanstack/react-router'
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'

import { NAV_ITEMS } from '#/components/layout/nav-items'
import { NETWORK_ERROR_MESSAGE } from '#/lib/auth'
import { AuthProvider } from '#/lib/auth/context'
import type { RefreshResult } from '#/lib/auth'
import { authStore, defaultInitState } from '#/lib/auth/store'
import type { SessionStatus } from '#/lib/auth/store'
import { getPinStatus } from '#/lib/lock/pin'
import { defaultLockState, lockStore } from '#/lib/lock/store'
import { getRouter } from '#/router'

import { makeAccount } from '../lib/accounts/fixtures'
import { makeSession, makeUser } from '../lib/auth/fixtures'
import { makeCategory } from '../lib/categories/fixtures'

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
// Data layar (akun, kategori, profil) diatur per tes; jaringan tidak disentuh.
const mockUseAccounts = jest.fn()
const mockUseCategories = jest.fn()

jest.mock('#/lib/accounts/queries', () => ({
  useAccounts: () => mockUseAccounts(),
}))
jest.mock('#/lib/categories/queries', () => ({
  useCategories: () => mockUseCategories(),
}))
jest.mock('#/lib/profile/api', () => ({
  ...jest.requireActual<object>('#/lib/profile/api'),
  fetchProfile: () => Promise.resolve(makeUser()),
}))
jest.mock('@sentry/react', () => ({ captureException: jest.fn() }))
jest.mock('@tanstack/react-router-devtools', () => ({
  TanStackRouterDevtoolsPanel: () => null,
}))

const HOME_GREETING = 'Halo, Budi'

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

function accountsLoaded(
  accounts: Array<ReturnType<typeof makeAccount>>,
  source: 'network' | 'cache' = 'network',
) {
  mockUseAccounts.mockReturnValue({
    isPending: false,
    isError: false,
    data: { accounts, source },
    refetch: jest.fn(),
  })
}

function categoriesLoaded(categories: Array<ReturnType<typeof makeCategory>>) {
  mockUseCategories.mockReturnValue({
    isPending: false,
    isError: false,
    data: { categories, source: 'network' },
    readOnly: false,
    refetch: jest.fn(),
  })
}

async function renderAt(path: string) {
  const router = getRouter()
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  router.update({
    history: createMemoryHistory({ initialEntries: [path] }),
  })
  await act(async () => {
    render(
      <AuthProvider>
        <QueryClientProvider client={client}>
          <RouterProvider router={router} />
        </QueryClientProvider>
      </AuthProvider>,
    )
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
    accountsLoaded([])
    categoriesLoaded([])
  })

  describe('guard (authenticated)', () => {
    it('status unknown memanggil refresh; berhasil → Beranda di AppShell', async () => {
      refreshResolves('authenticated')

      await renderAt('/')

      await waitFor(() => {
        expect(screen.getByText(HOME_GREETING)).toBeInTheDocument()
      })
      expect(mockRefreshSession).toHaveBeenCalledTimes(1)
      expect(screen.getByTestId('app-shell')).toContainElement(
        screen.getByText(HOME_GREETING),
      )
      expect(screen.getByRole('heading', { name: HOME_GREETING })).toBeVisible()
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

      expect(screen.getByText(HOME_GREETING)).toBeInTheDocument()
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
        expect(screen.getByText(HOME_GREETING)).toBeInTheDocument()
      })
      expect(mockRefreshSession).toHaveBeenCalledTimes(1)
    })
  })

  describe('guard (auth)', () => {
    it('status unknown + cookie refresh valid → diarahkan ke /', async () => {
      refreshResolves('authenticated')

      await renderAt('/sign-in')

      await waitFor(() => {
        expect(screen.getByText(HOME_GREETING)).toBeInTheDocument()
      })
      expect(mockRefreshSession).toHaveBeenCalledTimes(1)
    })

    it('sudah authenticated → diarahkan ke / tanpa refresh', async () => {
      setStatus('authenticated')

      await renderAt('/sign-in')

      await waitFor(() => {
        expect(screen.getByText(HOME_GREETING)).toBeInTheDocument()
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
        expect(screen.getByText(HOME_GREETING)).toBeInTheDocument()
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

  describe('rute Sprint 1', () => {
    beforeEach(() => {
      setStatus('authenticated')
    })

    it.each([
      ['/accounts', 'Akun'],
      ['/categories', 'Kategori'],
      ['/profile', 'Profil'],
      ['/security', 'Keamanan'],
    ])('%s dirender di dalam AppShell', async (path, heading) => {
      accountsLoaded([makeAccount()])
      categoriesLoaded([makeCategory()])

      const router = await renderAt(path)

      expect(
        await screen.findByRole('heading', { level: 1, name: heading }),
      ).toBeVisible()
      expect(router.state.location.pathname).toBe(path)
      expect(screen.getByTestId('app-shell')).toContainElement(
        screen.getByRole('heading', { level: 1, name: heading }),
      )
    })

    it('tanpa PIN: /accounts dan /categories dialihkan ke /security', async () => {
      jest.mocked(getPinStatus).mockResolvedValue({
        configured: false,
        failedAttempts: 0,
        locked: false,
      })

      for (const path of ['/accounts', '/categories', '/']) {
        const router = await renderAt(path)

        await waitFor(() => {
          expect(router.state.location.pathname).toBe('/security')
        })
        cleanup()
      }
    })

    it.each(['/security', '/profile'])(
      'tanpa PIN: %s tetap terbuka',
      async (path) => {
        jest.mocked(getPinStatus).mockResolvedValue({
          configured: false,
          failedAttempts: 0,
          locked: false,
        })

        const router = await renderAt(path)

        expect(await screen.findByTestId('app-shell')).toBeInTheDocument()
        expect(router.state.location.pathname).toBe(path)
      },
    )

    it('navigasi bawah memuat Beranda, Akun, Kategori, Profil dan berpindah rute', async () => {
      const router = await renderAt('/')
      const nav = await screen.findByRole('navigation', {
        name: 'Navigasi utama',
      })

      expect(
        within(nav)
          .getAllByRole('link')
          .map((link) => link.textContent),
      ).toEqual(NAV_ITEMS.map((item) => item.label))

      for (const [label, path] of [
        ['Akun', '/accounts'],
        ['Kategori', '/categories'],
        ['Profil', '/profile'],
        ['Beranda', '/'],
      ]) {
        await act(async () => {
          fireEvent.click(within(nav).getByRole('link', { name: label }))
        })

        await waitFor(() => {
          expect(router.state.location.pathname).toBe(path)
        })
        expect(within(nav).getByRole('link', { name: label })).toHaveAttribute(
          'aria-current',
          'page',
        )
      }
    })

    it('Profil menautkan ke /security lewat router', async () => {
      const router = await renderAt('/profile')

      await act(async () => {
        fireEvent.click(
          await screen.findByRole('link', { name: /Kunci aplikasi/ }),
        )
      })

      await waitFor(() => {
        expect(router.state.location.pathname).toBe('/security')
      })
    })
  })

  describe('Beranda', () => {
    beforeEach(() => {
      setStatus('authenticated')
    })

    it('ringkasan: total saldo akun aktif, jumlah kategori, aksi cepat', async () => {
      accountsLoaded([
        makeAccount({ id: 'a', balance: 50_000 }),
        makeAccount({ id: 'b', balance: 2_500_000 }),
        makeAccount({
          id: 'c',
          balance: 900_000,
          archivedAt: '2026-12-22T03:00:00.000Z',
        }),
      ])
      categoriesLoaded([
        makeCategory({ id: '1' }),
        makeCategory({ id: '2' }),
        makeCategory({ id: '3', kind: 'fixed' }),
        makeCategory({
          id: '4',
          archivedAt: '2026-12-22T03:00:00.000Z',
        }),
      ])

      const router = await renderAt('/')

      expect(await screen.findByText('Rp 2.550.000')).toBeVisible()
      expect(screen.getByText('2 akun aktif')).toBeVisible()
      expect(
        screen.getByText('Fleksibel').nextElementSibling,
      ).toHaveTextContent('2')
      expect(screen.getByText('Tetap').nextElementSibling).toHaveTextContent(
        '1',
      )

      const actions = screen.getByRole('navigation', { name: 'Aksi cepat' })

      await act(async () => {
        fireEvent.click(
          within(actions).getByRole('link', { name: 'Kelola kategori' }),
        )
      })

      await waitFor(() => {
        expect(router.state.location.pathname).toBe('/categories')
      })
    })

    it('tanpa akun aktif: ajakan menambah akun pertama', async () => {
      accountsLoaded([makeAccount({ archivedAt: '2026-12-22T03:00:00.000Z' })])

      const router = await renderAt('/')
      const link = await screen.findByRole('link', {
        name: 'Tambah akun pertama',
      })

      expect(screen.queryByText('Total saldo')).not.toBeInTheDocument()

      await act(async () => {
        fireEvent.click(link)
      })

      await waitFor(() => {
        expect(router.state.location.pathname).toBe('/accounts')
      })
    })

    it('data dari cache perangkat diberi catatan', async () => {
      accountsLoaded([makeAccount()], 'cache')

      await renderAt('/')

      expect(await screen.findByRole('status')).toHaveTextContent(
        'tersimpan di perangkat',
      )
    })

    it('gagal memuat akun: pesan dan tombol coba lagi', async () => {
      const refetch = jest.fn()

      mockUseAccounts.mockReturnValue({
        isPending: false,
        isError: true,
        data: undefined,
        refetch,
      })

      await renderAt('/')
      fireEvent.click(await screen.findByRole('button', { name: 'Coba lagi' }))

      expect(screen.getByText('Saldo belum bisa dimuat')).toBeVisible()
      expect(refetch).toHaveBeenCalledTimes(1)
    })

    it('tanpa angka anggaran palsu', async () => {
      await renderAt('/')

      await screen.findByText(HOME_GREETING)

      expect(screen.queryByText(/Batas harian: Rp/)).not.toBeInTheDocument()
      expect(
        screen.getByText(/Batas harian tampil di sini setelah anggaran/),
      ).toBeVisible()
    })
  })

  it('path tidak dikenal menampilkan NotFound', async () => {
    await renderAt('/tidak-ada')

    expect(
      screen.getByRole('heading', { name: 'Not Found' }),
    ).toBeInTheDocument()
  })
})
