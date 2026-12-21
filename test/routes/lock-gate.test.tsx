import '../lib/db/structured-clone'
import 'fake-indexeddb/auto'
import { webcrypto } from 'node:crypto'
import { TextEncoder } from 'node:util'

import { RouterProvider, createMemoryHistory } from '@tanstack/react-router'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { deleteDB } from 'idb'

import { NETWORK_ERROR_MESSAGE } from '#/lib/auth'
import { AuthProvider } from '#/lib/auth/context'
import type { RefreshResult } from '#/lib/auth'
import { authStore, defaultInitState } from '#/lib/auth/store'
import type { SessionStatus } from '#/lib/auth/store'
import { navigation } from '#/lib/axios'
import { closeDb } from '#/lib/db/database'
import { cacheSessionUser, ensureOwner } from '#/lib/db/owner'
import { DB_NAME } from '#/lib/db/schema'
import { IDLE_LOCK_MS } from '#/lib/lock/gate'
import { lockNavigation } from '#/lib/lock/navigation'
import { PIN_KV_KEY, setPin } from '#/lib/lock/pin'
import type { PinRecord } from '#/lib/lock/pin'
import { defaultLockState, lockStore } from '#/lib/lock/store'
import { kvGet, kvSet } from '#/lib/db/stores'
import { getRouter } from '#/router'

import { makeSession, makeUser } from '../lib/auth/fixtures'

// jsdom tidak punya `crypto.subtle` dan `TextEncoder`; pakai milik Node.
Object.defineProperty(globalThis, 'crypto', {
  value: webcrypto,
  configurable: true,
})
Object.defineProperty(globalThis, 'TextEncoder', {
  value: TextEncoder,
  configurable: true,
})

const mockRefreshSession = jest.fn<Promise<RefreshResult>, []>()
const mockSignOutAction = jest.fn<Promise<void>, [object?]>()

jest.mock('#/lib/auth', () => ({
  ...jest.requireActual<object>('#/lib/auth'),
  refreshSession: () => mockRefreshSession(),
  signOutAction: (options?: object) => mockSignOutAction(options),
}))
// Data Beranda tidak relevan di sini; sisakan keadaan memuat.
jest.mock('#/lib/accounts/queries', () => ({
  useAccounts: () => ({ isPending: true, isError: false, data: undefined }),
}))
jest.mock('#/lib/categories/queries', () => ({
  useCategories: () => ({ isPending: true, isError: false, data: undefined }),
}))
jest.mock('@sentry/react', () => ({ captureException: jest.fn() }))
jest.mock('@tanstack/react-router-devtools', () => ({
  TanStackRouterDevtoolsPanel: () => null,
}))

const PIN = '135790'
const WRONG_PIN = '000000'
const HOME_GREETING = 'Halo, Budi'
const user = makeUser()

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
    if (result === 'offline') authStore.getState().markOffline()
    else setStatus(result)

    return result
  })
}

/** Perangkat yang sudah pernah dipakai: pemilik tercatat, PIN dibuat. */
async function seedDevice({ pin = true, owner = true } = {}) {
  if (owner) {
    await ensureOwner(user.id)
    await cacheSessionUser(user)
  }

  if (pin) await setPin(PIN)

  // Dokumen baru: gerbang belum tahu apa-apa dan mulai terkunci.
  lockStore.setState(defaultLockState)
}

async function renderAt(path: string) {
  const router = getRouter()

  router.update({ history: createMemoryHistory({ initialEntries: [path] }) })
  await act(async () => {
    render(
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>,
    )
  })

  return router
}

// Satu `act` per digit: PinPad membaca digit dari render terakhir.
async function typePin(pin: string) {
  for (const digit of pin) {
    await act(async () => {
      fireEvent.keyDown(document.body, { key: digit })
    })
  }
}

function setVisibility(state: 'hidden' | 'visible') {
  Object.defineProperty(document, 'visibilityState', {
    value: state,
    configurable: true,
  })
  fireEvent(document, new Event('visibilitychange'))
}

async function navigateTo(router: ReturnType<typeof getRouter>, to: string) {
  await act(async () => {
    await router.navigate({ to })
  })
}

const lockScreen = () => screen.queryByTestId('lock-screen')
const appShell = () => screen.queryByTestId('app-shell')

beforeEach(() => {
  authStore.setState(defaultInitState)
  lockStore.setState(defaultLockState)
  mockRefreshSession.mockReset()
  mockSignOutAction.mockReset().mockResolvedValue(undefined)
  jest.spyOn(lockNavigation, 'toSignInPinLocked').mockImplementation()
  jest.spyOn(lockNavigation, 'toSignIn').mockImplementation()
  jest.spyOn(navigation, 'toSignIn').mockImplementation()
})

afterEach(async () => {
  jest.useRealTimers()
  jest.restoreAllMocks()
  setVisibility('visible')
  await closeDb()
  await deleteDB(DB_NAME)
})

describe('cold start dengan PIN', () => {
  it('menampilkan layar kunci dan tidak pernah merender isi aplikasi', async () => {
    await seedDevice()
    refreshResolves('authenticated')

    // Isi aplikasi tidak boleh muncul walau hanya satu bingkai.
    let leaked = false
    const observer = new MutationObserver(() => {
      leaked ||= document.querySelector('[data-testid="app-shell"]') !== null
    })

    observer.observe(document.body, { childList: true, subtree: true })

    await renderAt('/')
    await waitFor(() => expect(lockScreen()).toBeInTheDocument())
    observer.disconnect()

    expect(leaked).toBe(false)
    expect(appShell()).not.toBeInTheDocument()
    expect(screen.queryByText(HOME_GREETING)).not.toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: 'Aplikasi terkunci' }),
    ).toBeVisible()
    // Satu PinPad saja yang mendengarkan keyboard.
    expect(screen.getAllByRole('group')).toHaveLength(1)
    expect(screen.getByRole('button', { name: 'Keluar' })).toBeEnabled()
  })

  it('layar kunci opak dan menutupi seluruh viewport', async () => {
    await seedDevice()
    refreshResolves('authenticated')

    await renderAt('/')
    await waitFor(() => expect(lockScreen()).toBeInTheDocument())

    expect(lockScreen()).toHaveClass('fixed', 'inset-0', 'bg-brand')
    expect(lockScreen()?.className).not.toMatch(/bg-\S+\/\d+|opacity/)
  })

  it('PIN benar membuka aplikasi; sesi memori tidak disentuh', async () => {
    await seedDevice()
    refreshResolves('authenticated')

    await renderAt('/')
    await waitFor(() => expect(lockScreen()).toBeInTheDocument())

    const tokenBefore = authStore.getState().accessToken

    await typePin(PIN)

    await waitFor(() => expect(appShell()).toBeInTheDocument())
    expect(screen.getByText(HOME_GREETING)).toBeInTheDocument()
    expect(lockScreen()).not.toBeInTheDocument()
    expect(authStore.getState().accessToken).toBe(tokenBefore)
    expect(mockSignOutAction).not.toHaveBeenCalled()
  })

  it('PIN salah: pesan sisa percobaan, tetap terkunci', async () => {
    await seedDevice()
    refreshResolves('authenticated')

    await renderAt('/')
    await waitFor(() => expect(lockScreen()).toBeInTheDocument())
    await typePin(WRONG_PIN)

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'PIN salah. Sisa 4 percobaan.',
    )
    expect(lockScreen()).toBeInTheDocument()
    expect(appShell()).not.toBeInTheDocument()
  })

  it('5× salah: keluar tanpa menghapus data lokal, ke /sign-in dengan pesan', async () => {
    await seedDevice()
    refreshResolves('authenticated')

    await renderAt('/')
    await waitFor(() => expect(lockScreen()).toBeInTheDocument())

    for (let attempt = 4; attempt >= 0; attempt -= 1) {
      await typePin(WRONG_PIN)

      if (attempt > 0) {
        await screen.findByText(`PIN salah. Sisa ${attempt} percobaan.`)
        await waitFor(() =>
          expect(screen.getByRole('button', { name: '1' })).toBeEnabled(),
        )
      }
    }

    await waitFor(() =>
      expect(lockNavigation.toSignInPinLocked).toHaveBeenCalledTimes(1),
    )
    expect(mockSignOutAction).toHaveBeenCalledTimes(1)
    expect(mockSignOutAction).toHaveBeenCalledWith({ keepLocalData: true })
    expect(appShell()).not.toBeInTheDocument()
    // PIN tetap ada dengan hitungan penuh: wajib masuk ulang online (K-6).
    expect(await kvGet<PinRecord>(PIN_KV_KEY)).toMatchObject({
      failedAttempts: 5,
    })
  })

  it('cold start dengan PIN sudah terkunci: langsung keluar, tanpa menerima PIN', async () => {
    await seedDevice()
    await kvSet(PIN_KV_KEY, {
      ...(await kvGet<PinRecord>(PIN_KV_KEY)),
      failedAttempts: 5,
    })
    refreshResolves('authenticated')

    await renderAt('/')

    await waitFor(() =>
      expect(lockNavigation.toSignInPinLocked).toHaveBeenCalledTimes(1),
    )
    expect(mockSignOutAction).toHaveBeenCalledWith({ keepLocalData: true })
    expect(screen.getByRole('button', { name: '1' })).toBeDisabled()
  })

  it('layar masuk menampilkan pesan PIN terkunci', async () => {
    refreshResolves('anonymous')

    await renderAt('/sign-in?pinLocked=1')

    expect(screen.getByRole('status')).toHaveTextContent(
      /PIN salah terlalu sering.*Masuk lagi dengan kata sandi/,
    )
  })
})

describe('PIN wajib (K-5)', () => {
  it('belum ada PIN: tujuan apa pun dialihkan ke /security, tanpa layar kunci', async () => {
    await seedDevice({ pin: false })
    refreshResolves('authenticated')

    const router = await renderAt('/accounts')

    await waitFor(() =>
      expect(
        screen.getByRole('heading', { name: 'Buat PIN' }),
      ).toBeInTheDocument(),
    )
    expect(router.state.location.pathname).toBe('/security')
    expect(lockScreen()).not.toBeInTheDocument()
    expect(appShell()).toBeInTheDocument()
    expect(screen.getAllByRole('group')).toHaveLength(1)
  })

  it('halaman lain tetap tertutup selama PIN belum dibuat; /profile terbuka untuk keluar', async () => {
    await seedDevice({ pin: false })
    refreshResolves('authenticated')

    const router = await renderAt('/security')

    await navigateTo(router, '/categories')
    await waitFor(() =>
      expect(router.state.location.pathname).toBe('/security'),
    )

    await navigateTo(router, '/profile')
    await waitFor(() => expect(router.state.location.pathname).toBe('/profile'))
    expect(lockScreen()).not.toBeInTheDocument()

    await navigateTo(router, '/')
    await waitFor(() =>
      expect(router.state.location.pathname).toBe('/security'),
    )
  })

  it('PIN selesai dibuat: tidak langsung terkunci dan halaman lain terbuka', async () => {
    await seedDevice({ pin: false })
    refreshResolves('authenticated')

    const router = await renderAt('/security')

    await screen.findByRole('group', { name: 'Buat PIN 6 digit' })
    await typePin(PIN)
    await screen.findByRole('group', { name: 'Ulangi PIN' })
    await typePin(PIN)
    await screen.findByText('PIN berhasil dibuat.')

    // Tidak langsung terkunci setelah membuat PIN sendiri.
    expect(lockScreen()).not.toBeInTheDocument()

    await navigateTo(router, '/')
    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
    expect(screen.getByText(HOME_GREETING)).toBeInTheDocument()
    expect(lockScreen()).not.toBeInTheDocument()
  })
})

describe('pemicu kunci', () => {
  async function openApp() {
    await seedDevice()
    refreshResolves('authenticated')
    await renderAt('/')
    await waitFor(() => expect(lockScreen()).toBeInTheDocument())
    await typePin(PIN)
    await waitFor(() => expect(appShell()).toBeInTheDocument())
  }

  it('idle 60 detik mengunci; aktivitas memulai ulang hitungan', async () => {
    await seedDevice()
    refreshResolves('authenticated')
    // Jam palsu dipasang sebelum render agar pewaktu idle memakainya.
    jest.useFakeTimers({
      doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'],
    })
    await renderAt('/')
    await waitFor(() => expect(lockScreen()).toBeInTheDocument())
    // PBKDF2 memakai thread pool nyata; di bawah jam palsu PIN dilewati.
    await act(async () => lockStore.getState().unlock())
    await waitFor(() => expect(appShell()).toBeInTheDocument())

    await act(async () => {
      jest.advanceTimersByTime(IDLE_LOCK_MS - 1_000)
    })
    expect(appShell()).toBeInTheDocument()

    await act(async () => {
      fireEvent.pointerDown(document.body)
      jest.advanceTimersByTime(IDLE_LOCK_MS - 1_000)
    })
    expect(appShell()).toBeInTheDocument()

    await act(async () => {
      jest.advanceTimersByTime(1_000)
    })

    expect(lockScreen()).toBeInTheDocument()
    expect(appShell()).not.toBeInTheDocument()
    expect(authStore.getState().status).toBe('authenticated')
  })

  it.each(['hidden', 'visible'] as const)(
    'visibilitychange → %s mengunci; isi aplikasi hilang dari DOM',
    async (state) => {
      await openApp()

      await act(async () => setVisibility(state))

      expect(lockScreen()).toBeInTheDocument()
      expect(appShell()).not.toBeInTheDocument()
      expect(screen.queryByText(HOME_GREETING)).not.toBeInTheDocument()
    },
  )

  it('terkunci saat di /security: halaman Keamanan lepas, hanya satu PinPad', async () => {
    await seedDevice()
    refreshResolves('authenticated')
    const router = await renderAt('/security')

    await waitFor(() => expect(lockScreen()).toBeInTheDocument())
    await typePin(PIN)
    await screen.findByRole('heading', { name: 'Keamanan' })

    await act(async () => setVisibility('hidden'))

    expect(lockScreen()).toBeInTheDocument()
    expect(
      screen.queryByRole('heading', { name: 'Keamanan' }),
    ).not.toBeInTheDocument()
    expect(screen.getAllByRole('group')).toHaveLength(1)
    expect(router.state.location.pathname).toBe('/security')

    // Ketikan PIN hanya sampai ke layar kunci.
    await typePin(PIN)
    await screen.findByRole('heading', { name: 'Keamanan' })
    expect(lockScreen()).not.toBeInTheDocument()
    expect(screen.queryAllByRole('group')).toHaveLength(0)
  })
})

describe('buka offline', () => {
  it('refresh gagal karena jaringan + profil cache + PIN: terkunci, lalu baca-saja', async () => {
    await seedDevice()
    refreshResolves('offline')

    const router = await renderAt('/')

    await waitFor(() => expect(lockScreen()).toBeInTheDocument())
    expect(router.state.location.pathname).toBe('/')
    expect(authStore.getState()).toMatchObject({
      status: 'offline',
      accessToken: null,
      user,
    })
    expect(screen.getByRole('status')).toHaveTextContent(/offline/)
    expect(appShell()).not.toBeInTheDocument()

    await typePin(PIN)

    await waitFor(() => expect(appShell()).toBeInTheDocument())
    expect(screen.getByText(HOME_GREETING)).toBeInTheDocument()
    // Sinkron ditahan: sesi belum `authenticated`.
    expect(authStore.getState().status).toBe('offline')
  })

  it('online kembali: refresh, status authenticated, app lanjut tanpa layar kunci', async () => {
    await seedDevice()
    refreshResolves('offline')
    await renderAt('/')
    await waitFor(() => expect(lockScreen()).toBeInTheDocument())
    await typePin(PIN)
    await waitFor(() => expect(appShell()).toBeInTheDocument())

    refreshResolves('authenticated')
    await act(async () => {
      window.dispatchEvent(new Event('online'))
    })

    await waitFor(() =>
      expect(authStore.getState().status).toBe('authenticated'),
    )
    expect(mockRefreshSession).toHaveBeenCalledTimes(2)
    expect(appShell()).toBeInTheDocument()
    expect(lockScreen()).not.toBeInTheDocument()
    expect(navigation.toSignIn).not.toHaveBeenCalled()
  })

  it('online kembali tetapi sesi ditolak: ke layar masuk', async () => {
    await seedDevice()
    refreshResolves('offline')
    await renderAt('/')
    await waitFor(() => expect(lockScreen()).toBeInTheDocument())

    refreshResolves('anonymous')
    await act(async () => {
      window.dispatchEvent(new Event('online'))
    })

    await waitFor(() => expect(navigation.toSignIn).toHaveBeenCalledTimes(1))
    expect(navigation.toSignIn).toHaveBeenCalledWith({ redirect: '/' })
  })

  it.each([
    ['tanpa PIN', { pin: false }],
    ['tanpa profil cache', { owner: false }],
  ])('offline %s: ke /sign-in?offline=1', async (_name, options) => {
    await seedDevice(options)
    refreshResolves('offline')

    const router = await renderAt('/')

    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent(
        NETWORK_ERROR_MESSAGE,
      ),
    )
    expect(router.state.location.href).toBe('/sign-in?offline=1')
    expect(lockScreen()).not.toBeInTheDocument()
  })

  it('profil cache milik pemilik lain tidak dipakai', async () => {
    await seedDevice()
    await kvSet('session.owner', 'bukan-pemilik')
    refreshResolves('offline')

    const router = await renderAt('/')

    await waitFor(() =>
      expect(router.state.location.href).toBe('/sign-in?offline=1'),
    )
    expect(authStore.getState().user).toBeNull()
  })
})
