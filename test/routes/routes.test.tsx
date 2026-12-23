import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider, createMemoryHistory } from '@tanstack/react-router'
import {
  act,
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
import { getRouter } from '#/router'

import { makeAccount } from '../lib/accounts/fixtures'
import { makeSession, makeUser } from '../lib/auth/fixtures'
import { makeCategory } from '../lib/categories/fixtures'

const mockLoginAction = jest.fn()
const mockRefreshSession = jest.fn<Promise<RefreshResult>, []>()
const mockOpenOffline = jest.fn<Promise<boolean>, []>()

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
// Beranda: angka batas harian dan gerbang onboarding diuji di test/routes/home.
const mockUseDailyLimit = jest.fn()

jest.mock('#/lib/daily-limit/use-daily-limit', () => ({
  useDailyLimit: () => mockUseDailyLimit(),
}))
jest.mock('#/lib/budgets/queries', () => ({
  useBudget: () => ({ data: undefined }),
}))
jest.mock('#/lib/transactions/queries', () => ({
  useTransactionsView: () => ({ isPending: true, data: undefined }),
}))
// Layar Berulang: daftar dan pemetaan error diuji di test/routes/recurring.
jest.mock('#/lib/recurring/queries', () => ({
  ...jest.requireActual<object>('#/lib/recurring/queries'),
  useRecurringRules: () => ({
    isPending: false,
    isError: false,
    data: { rules: [], source: 'network' },
    readOnly: false,
    refetch: jest.fn(),
  }),
}))
jest.mock('#/lib/profile/api', () => ({
  ...jest.requireActual<object>('#/lib/profile/api'),
  fetchProfile: () => Promise.resolve(makeUser()),
}))
jest.mock('#/lib/auth/offline', () => ({
  openOffline: () => mockOpenOffline(),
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
    mockOpenOffline.mockReset()
    mockOpenOffline.mockResolvedValue(false)
    mockLoginAction.mockReset()
    mockRefreshSession.mockReset()
    accountsLoaded([])
    categoriesLoaded([])
    mockUseDailyLimit.mockReturnValue({
      today: '2026-12-21',
      budget: null,
      view: null,
      spending: { spentBeforeToday: 0, spentToday: 0 },
      isPending: false,
      isError: false,
      refetch: jest.fn(),
    })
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

    it('refresh gagal karena jaringan + profil cache → Beranda baca-saja tanpa token', async () => {
      refreshResolves('offline')
      mockOpenOffline.mockImplementation(async () => {
        authStore.getState().restoreOfflineUser(makeUser())

        return true
      })

      const router = await renderAt('/')

      expect(await screen.findByText(HOME_GREETING)).toBeVisible()
      expect(router.state.location.pathname).toBe('/')
      expect(authStore.getState()).toMatchObject({
        status: 'offline',
        accessToken: null,
      })
    })

    it('refresh gagal karena jaringan tanpa profil cache → /sign-in?offline=1 dengan pesan', async () => {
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
      // Tujuan `?aksi=catat` membuka form catat, lalu param dihapus dari URL.
      expect(
        await screen.findByRole('dialog', { name: 'Catat transaksi' }),
      ).toBeVisible()
      await waitFor(() => {
        expect(router.state.location.href).toBe('/')
      })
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
      ['/recurring', 'Transaksi berulang'],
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

    it('rute Sprint 2–4 dan tujuan navigasi bawah terdaftar di routeTree', () => {
      const registered = Object.keys(getRouter().routesByPath)

      expect(registered).toEqual(
        expect.arrayContaining([
          '/transactions',
          '/budget',
          '/goals',
          '/onboarding',
          '/recurring',
          '/reports',
          '/profile/notifications',
        ]),
      )

      for (const item of NAV_ITEMS) {
        expect(registered).toContain(item.to)
      }
    })

    it('navigasi bawah memuat Beranda, Riwayat, Anggaran, Target, Profil dan berpindah rute', async () => {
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
  })

  describe('Beranda', () => {
    beforeEach(() => {
      setStatus('authenticated')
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
  })

  it('path tidak dikenal menampilkan NotFound', async () => {
    await renderAt('/tidak-ada')

    expect(
      screen.getByRole('heading', { name: 'Not Found' }),
    ).toBeInTheDocument()
  })
})
