import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { ApiError } from '#/lib/errors/api-error'
import { AuthProvider } from '#/lib/auth/context'
import { authStore, defaultInitState } from '#/lib/auth/store'
import { profileNavigation } from '#/lib/profile/navigation'
import { Route } from '#/routes/(authenticated)/profile/index'

import { makeSession, makeUser } from '../../lib/auth/fixtures'

const mockSignOut = jest.fn()
const mockDeleteAccount = jest.fn()
const mockFetchProfile = jest.fn()
const mockUpdateProfile = jest.fn()
const mockCountPending = jest.fn()

jest.mock('#/lib/auth', () => ({
  ...jest.requireActual<object>('#/lib/auth'),
  signOutAction: (...args: Array<unknown>) => mockSignOut(...args),
  deleteAccountAction: (...args: Array<unknown>) => mockDeleteAccount(...args),
}))
jest.mock('#/lib/profile/api', () => ({
  ...jest.requireActual<object>('#/lib/profile/api'),
  fetchProfile: () => mockFetchProfile(),
  updateProfile: (...args: Array<unknown>) => mockUpdateProfile(...args),
}))
jest.mock('#/lib/db/outbox', () => ({
  countPending: () => mockCountPending(),
}))

const ProfilePage = Route.options.component as React.ComponentType

// Jauh di depan agar muat ulang zona jatuh tempo (AuthProvider) tidak terpicu.
const PENDING_MAKASSAR = {
  timezone: 'Asia/Makassar',
  effectiveOn: '2099-01-01',
}
const PENDING_NOTE =
  'Zona waktu akan berganti ke Asia/Makassar (WITA) mulai Kamis, 1 Januari 2099.'

function apiError(status: number, code: string, attr: string | null = null) {
  return new ApiError(
    {
      type: status === 409 ? 'conflictError' : 'clientError',
      errors: [{ code, detail: code, attr }],
      timestamp: '2026-12-21T03:00:00.000Z',
    },
    status,
  )
}

function setOnline(online: boolean) {
  jest.spyOn(navigator, 'onLine', 'get').mockReturnValue(online)
  act(() => {
    window.dispatchEvent(new Event(online ? 'online' : 'offline'))
  })
}

let queryClient: QueryClient

async function renderPage() {
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })

  const rootRoute = createRootRoute()
  const pages = [
    '/profile',
    '/accounts',
    '/categories',
    '/recurring',
    '/reports',
    '/profile/notifications',
  ].map((path) =>
    createRoute({
      getParentRoute: () => rootRoute,
      path,
      component: () => (path === '/profile' ? <ProfilePage /> : <p>{path}</p>),
    }),
  )
  const router = createRouter({
    routeTree: rootRoute.addChildren(pages),
    history: createMemoryHistory({ initialEntries: ['/profile'] }),
  })

  await act(async () => {
    render(
      <AuthProvider>
        <QueryClientProvider client={queryClient}>
          <RouterProvider router={router} />
        </QueryClientProvider>
      </AuthProvider>,
    )
  })

  return router
}

describe('routes/(authenticated)/profile', () => {
  let toSignIn: jest.SpyInstance

  beforeEach(() => {
    jest.clearAllMocks()
    authStore.setState(defaultInitState)
    authStore.getState().setSession(makeSession('access'))
    mockFetchProfile.mockResolvedValue(makeUser())
    mockCountPending.mockResolvedValue(0)
    toSignIn = jest
      .spyOn(profileNavigation, 'toSignIn')
      .mockImplementation(() => undefined)
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  describe('tampilan', () => {
    it('memuat tautan ke Akun, Kategori, Transaksi berulang, Laporan, dan Notifikasi yang tak punya slot navigasi', async () => {
      const router = await renderPage()
      const links = within(
        screen.getByRole('navigation', { name: 'Kelola data' }),
      ).getAllByRole('link')

      expect(links.map((link) => link.getAttribute('href'))).toEqual([
        '/accounts',
        '/categories',
        '/recurring',
        '/reports',
        '/profile/notifications',
      ])
      expect(links[2]).toHaveAccessibleName(
        /Transaksi berulang\s*Tagihan dan pemasukan rutin/,
      )
      expect(links[3]).toHaveAccessibleName(
        /Laporan\s*Ringkasan bulanan dan CSV/,
      )
      expect(links[4]).toHaveAccessibleName(
        /Notifikasi\s*Peringatan batas dan pengingat/,
      )

      await userEvent.click(links[0])

      await waitFor(() =>
        expect(router.state.location.pathname).toBe('/accounts'),
      )
    })

    it.each([
      [/Transaksi berulang/, '/recurring'],
      [/Laporan/, '/reports'],
      [/Notifikasi/, '/profile/notifications'],
    ])('tautan %s membuka %s', async (name, path) => {
      const router = await renderPage()

      await userEvent.click(screen.getByRole('link', { name }))

      await waitFor(() => expect(router.state.location.pathname).toBe(path))
    })

    it('menampilkan akun, preferensi, keluar, dan zona berbahaya', async () => {
      await renderPage()

      expect(screen.getByRole('heading', { name: 'Profil' })).toBeVisible()
      expect(screen.getByLabelText('Nama')).toHaveValue('Budi')
      expect(screen.getByLabelText('Username')).toHaveValue('budi')

      const email = screen.getByLabelText('Email')

      expect(email).toHaveValue('budi@example.com')
      expect(email).toHaveAttribute('readonly')
      expect(screen.getByLabelText('Zona waktu')).toHaveValue('Asia/Jakarta')
      expect(screen.getByLabelText('Tanggal mulai periode')).toHaveValue('1')
      expect(
        screen.getByLabelText('Tanggal mulai periode'),
      ).toHaveAccessibleDescription(
        /Untuk tanggal 29–31, bulan yang lebih pendek memulai periode di hari terakhir/,
      )
      expect(screen.getByRole('button', { name: 'Keluar' })).toBeEnabled()
      expect(
        screen.getByRole('heading', { name: 'Zona berbahaya' }),
      ).toBeVisible()
    })

    it('tombol simpan nonaktif sampai ada perubahan', async () => {
      const user = userEvent.setup()

      await renderPage()

      const save = screen.getByRole('button', { name: 'Simpan perubahan' })

      expect(save).toBeDisabled()
      await user.type(screen.getByLabelText('Nama'), ' Santoso')
      expect(save).toBeEnabled()
    })

    it('profil dari server yang lebih baru memperbarui sesi dan isian yang belum diedit', async () => {
      mockFetchProfile.mockResolvedValue(makeUser({ name: 'Budi dari HP' }))

      await renderPage()

      await waitFor(() =>
        expect(screen.getByLabelText('Nama')).toHaveValue('Budi dari HP'),
      )
      expect(authStore.getState().user?.name).toBe('Budi dari HP')
    })

    it('isian yang sedang diedit tidak ditimpa pembaruan dari server', async () => {
      const user = userEvent.setup()
      let resolve!: (value: ReturnType<typeof makeUser>) => void

      mockFetchProfile.mockReturnValue(
        new Promise((res) => {
          resolve = res
        }),
      )
      await renderPage()
      await user.type(screen.getByLabelText('Nama'), ' X')
      await act(async () => {
        resolve(makeUser({ name: 'Budi dari HP', username: 'budi_hp' }))
      })

      await waitFor(() =>
        expect(screen.getByLabelText('Username')).toHaveValue('budi_hp'),
      )
      expect(screen.getByLabelText('Nama')).toHaveValue('Budi X')
    })

    it('offline: pemberitahuan, simpan, keluar, dan hapus akun dinonaktifkan', async () => {
      await renderPage()
      setOnline(false)

      expect(screen.getByRole('status')).toHaveTextContent(
        'Kamu sedang offline',
      )
      expect(
        screen.getByRole('button', { name: 'Simpan perubahan' }),
      ).toBeDisabled()
      expect(screen.getByRole('button', { name: 'Keluar' })).toBeDisabled()
      expect(screen.getByRole('button', { name: /Hapus akun/ })).toBeDisabled()
    })
  })

  describe('simpan profil', () => {
    it('mengirim hanya field yang berubah, menormalkan, lalu memperbarui sesi', async () => {
      const user = userEvent.setup()
      // D-06: server tidak mengubah `timezone`, zona baru jadi pending.
      const updated = makeUser({
        name: 'Budi Santoso',
        periodStartDay: 25,
        pendingTimezone: PENDING_MAKASSAR,
      })

      mockUpdateProfile.mockResolvedValue(updated)
      await renderPage()

      await user.clear(screen.getByLabelText('Nama'))
      await user.type(screen.getByLabelText('Nama'), ' Budi Santoso ')
      await user.selectOptions(
        screen.getByLabelText('Zona waktu'),
        'Asia/Makassar',
      )
      await user.selectOptions(
        screen.getByLabelText('Tanggal mulai periode'),
        '25',
      )
      await user.click(screen.getByRole('button', { name: 'Simpan perubahan' }))

      expect(mockUpdateProfile).toHaveBeenCalledWith({
        name: 'Budi Santoso',
        timezone: 'Asia/Makassar',
        periodStartDay: 25,
      })
      expect(await screen.findByRole('status')).toHaveTextContent(
        'Perubahan disimpan.',
      )
      expect(authStore.getState().user).toEqual(updated)
      expect(authStore.getState().user?.timezone).toBe('Asia/Jakarta')
      expect(screen.getByLabelText('Zona waktu')).toHaveValue('Asia/Makassar')
      expect(screen.getByText(PENDING_NOTE)).toBeVisible()
      expect(
        screen.getByRole('button', { name: 'Simpan perubahan' }),
      ).toBeDisabled()
    })

    it('username huruf besar otomatis jadi huruf kecil', async () => {
      const user = userEvent.setup()

      await renderPage()
      await user.clear(screen.getByLabelText('Username'))
      await user.type(screen.getByLabelText('Username'), 'Budi.Baru')

      expect(screen.getByLabelText('Username')).toHaveValue('budi.baru')
    })

    it('validasi klien: error per field dan tidak memanggil API', async () => {
      const user = userEvent.setup()

      await renderPage()
      await user.clear(screen.getByLabelText('Nama'))
      await user.clear(screen.getByLabelText('Username'))
      await user.type(screen.getByLabelText('Username'), 'a b')
      await user.click(screen.getByRole('button', { name: 'Simpan perubahan' }))

      expect(screen.getByLabelText('Nama')).toHaveAccessibleDescription(
        'Nama wajib diisi.',
      )
      expect(screen.getByLabelText('Username')).toBeInvalid()
      expect(
        screen.getByText(/^Username 3–30 karakter: huruf kecil/, {
          selector: '[role="alert"]',
        }),
      ).toBeVisible()
      expect(mockUpdateProfile).not.toHaveBeenCalled()
    })

    it('409 usernameTaken tampil di field username dan isian tetap', async () => {
      const user = userEvent.setup()

      mockUpdateProfile.mockRejectedValue(
        apiError(409, 'usernameTaken', 'username'),
      )
      await renderPage()
      await user.clear(screen.getByLabelText('Username'))
      await user.type(screen.getByLabelText('Username'), 'dipakai')
      await user.click(screen.getByRole('button', { name: 'Simpan perubahan' }))

      expect(await screen.findByText('Username sudah dipakai.')).toBeVisible()
      expect(screen.getByLabelText('Username')).toBeInvalid()
      expect(screen.getByLabelText('Username')).toHaveValue('dipakai')
      expect(authStore.getState().user?.username).toBe('budi')
    })

    it('error lain tampil sebagai pesan umum dan tombol aktif kembali', async () => {
      const user = userEvent.setup()

      mockUpdateProfile.mockRejectedValue(apiError(429, 'tooManyRequests'))
      await renderPage()
      await user.type(screen.getByLabelText('Nama'), 'x')
      await user.click(screen.getByRole('button', { name: 'Simpan perubahan' }))

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Terlalu banyak percobaan',
      )
      expect(
        screen.getByRole('button', { name: 'Simpan perubahan' }),
      ).toBeEnabled()
    })
  })

  describe('zona waktu berlaku besok (D-06)', () => {
    beforeEach(() => {
      authStore.setState(defaultInitState)
      authStore
        .getState()
        .setSession(
          makeSession('access', { pendingTimezone: PENDING_MAKASSAR }),
        )
      mockFetchProfile.mockResolvedValue(
        makeUser({ pendingTimezone: PENDING_MAKASSAR }),
      )
    })

    it('tanpa pending: hanya teks bantu, tanpa catatan', async () => {
      authStore.setState(defaultInitState)
      authStore.getState().setSession(makeSession('access'))
      mockFetchProfile.mockResolvedValue(makeUser({ pendingTimezone: null }))
      await renderPage()

      expect(screen.getByLabelText('Zona waktu')).toHaveAccessibleDescription(
        /Perubahan zona waktu berlaku mulai besok\./,
      )
      expect(screen.queryByText(/akan berganti ke/)).not.toBeInTheDocument()
      expect(
        screen.queryByRole('button', { name: 'Batalkan' }),
      ).not.toBeInTheDocument()
    })

    it('catatan pending tampil dari sesi; Batalkan mengirim zona efektif dan catatan hilang', async () => {
      const user = userEvent.setup()

      mockUpdateProfile.mockResolvedValue(makeUser({ pendingTimezone: null }))
      await renderPage()

      expect(screen.getByText(PENDING_NOTE)).toBeVisible()
      expect(screen.getByLabelText('Zona waktu')).toHaveValue('Asia/Makassar')

      await user.click(screen.getByRole('button', { name: 'Batalkan' }))

      expect(mockUpdateProfile).toHaveBeenCalledWith({
        timezone: 'Asia/Jakarta',
      })
      await waitFor(() =>
        expect(screen.queryByText(PENDING_NOTE)).not.toBeInTheDocument(),
      )
      expect(screen.getByLabelText('Zona waktu')).toHaveValue('Asia/Jakarta')
      expect(authStore.getState().user).toMatchObject({
        timezone: 'Asia/Jakarta',
        pendingTimezone: null,
      })
    })

    it('memilih zona yang sama dengan zona efektif menghapus pending', async () => {
      const user = userEvent.setup()

      mockUpdateProfile.mockResolvedValue(makeUser({ pendingTimezone: null }))
      await renderPage()
      await user.selectOptions(
        screen.getByLabelText('Zona waktu'),
        'Asia/Jakarta',
      )
      await user.click(screen.getByRole('button', { name: 'Simpan perubahan' }))

      expect(mockUpdateProfile).toHaveBeenCalledWith({
        timezone: 'Asia/Jakarta',
      })
      await waitFor(() =>
        expect(screen.queryByText(PENDING_NOTE)).not.toBeInTheDocument(),
      )
      expect(authStore.getState().user?.pendingTimezone).toBeNull()
    })

    it('Batalkan gagal: pesan tampil dan catatan tetap', async () => {
      const user = userEvent.setup()

      mockUpdateProfile.mockRejectedValue(apiError(429, 'tooManyRequests'))
      await renderPage()
      await user.click(screen.getByRole('button', { name: 'Batalkan' }))

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Terlalu banyak percobaan',
      )
      expect(screen.getByText(PENDING_NOTE)).toBeVisible()
      expect(authStore.getState().user?.pendingTimezone).toEqual(
        PENDING_MAKASSAR,
      )
    })

    it('server mengembalikan pending null: catatan hilang dari layar dan sesi', async () => {
      mockFetchProfile.mockResolvedValue(makeUser({ pendingTimezone: null }))
      await renderPage()
      setOnline(true)

      await waitFor(() =>
        expect(screen.queryByText(PENDING_NOTE)).not.toBeInTheDocument(),
      )
      expect(authStore.getState().user?.pendingTimezone).toBeNull()
    })

    it('offline: catatan tetap tampil, Batalkan nonaktif', async () => {
      await renderPage()
      setOnline(false)

      expect(screen.getByText(PENDING_NOTE)).toBeVisible()
      expect(screen.getByRole('button', { name: 'Batalkan' })).toBeDisabled()
    })
  })

  describe('sesi berakhir saat halaman terbuka', () => {
    it('cache dikosongkan tanpa pengguna: /me tidak diambil ulang (tanpa token)', async () => {
      await renderPage()
      // Tes offline sebelumnya meninggalkan `onlineManager` TanStack offline.
      setOnline(true)
      await waitFor(() => expect(mockFetchProfile).toHaveBeenCalledTimes(1))

      await act(async () => {
        authStore.getState().clear('anonymous')
        queryClient.clear()
      })

      expect(mockFetchProfile).toHaveBeenCalledTimes(1)
    })
  })

  describe('keluar', () => {
    it('konfirmasi lalu keluar dan muat ulang ke layar masuk', async () => {
      const user = userEvent.setup()

      mockSignOut.mockResolvedValue(undefined)
      await renderPage()
      await user.click(screen.getByRole('button', { name: 'Keluar' }))

      const dialog = screen.getByRole('alertdialog', {
        name: 'Keluar dari akun?',
      })

      expect(dialog).toHaveAccessibleDescription(
        /Data di perangkat ini ikut dihapus/,
      )
      expect(mockSignOut).not.toHaveBeenCalled()

      await user.click(within(dialog).getByRole('button', { name: 'Keluar' }))

      await waitFor(() => expect(toSignIn).toHaveBeenCalledWith())
      expect(mockSignOut).toHaveBeenCalledTimes(1)
    })

    it('membatalkan tidak keluar', async () => {
      const user = userEvent.setup()

      await renderPage()
      await user.click(screen.getByRole('button', { name: 'Keluar' }))
      await user.click(screen.getByRole('button', { name: 'Batal' }))

      expect(mockSignOut).not.toHaveBeenCalled()
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    })

    it('memperingatkan catatan yang belum tersinkron', async () => {
      const user = userEvent.setup()

      mockCountPending.mockResolvedValue(3)
      await renderPage()
      await user.click(screen.getByRole('button', { name: 'Keluar' }))

      await waitFor(() =>
        expect(screen.getByRole('alertdialog')).toHaveAccessibleDescription(
          /3 catatan yang belum tersinkron akan hilang/,
        ),
      )
    })
  })

  describe('hapus akun', () => {
    async function openDeleteDialog() {
      const user = userEvent.setup()

      await renderPage()
      await user.click(screen.getByRole('button', { name: /Hapus akun/ }))

      return {
        user,
        dialog: screen.getByRole('alertdialog', { name: 'Hapus akun?' }),
      }
    }

    it('dialog menjelaskan konsekuensi permanen dan meminta sandi', async () => {
      const { dialog } = await openDeleteDialog()

      expect(dialog).toHaveTextContent('tidak bisa dipulihkan')
      expect(dialog).toHaveAccessibleDescription(
        /dihapus permanen dari server dan perangkat ini/,
      )
      expect(within(dialog).getByLabelText('Kata sandi')).toHaveAttribute(
        'type',
        'password',
      )
      expect(
        within(dialog).getByRole('button', { name: 'Hapus akun permanen' }),
      ).toHaveClass('bg-danger')
    })

    it('sandi kosong: error di field, tidak memanggil API', async () => {
      const { user, dialog } = await openDeleteDialog()

      await user.click(
        within(dialog).getByRole('button', { name: 'Hapus akun permanen' }),
      )

      expect(
        within(dialog).getByLabelText('Kata sandi'),
      ).toHaveAccessibleDescription('Masukkan kata sandi untuk melanjutkan.')
      expect(mockDeleteAccount).not.toHaveBeenCalled()
    })

    it('reauthFailed: pesan di field sandi dan dialog tetap terbuka', async () => {
      const { user, dialog } = await openDeleteDialog()

      mockDeleteAccount.mockResolvedValue({
        ok: false,
        message: 'Kata sandi salah.',
        error: apiError(401, 'reauthFailed'),
      })
      await user.type(within(dialog).getByLabelText('Kata sandi'), 'salah')
      await user.click(
        within(dialog).getByRole('button', { name: 'Hapus akun permanen' }),
      )

      expect(await within(dialog).findByText('Kata sandi salah.')).toBeVisible()
      expect(within(dialog).getByLabelText('Kata sandi')).toBeInvalid()
      expect(toSignIn).not.toHaveBeenCalled()
      expect(
        within(dialog).getByRole('button', { name: 'Hapus akun permanen' }),
      ).toBeEnabled()
    })

    it('error lain (mis. 429) tampil sebagai pesan umum di dialog', async () => {
      const { user, dialog } = await openDeleteDialog()

      mockDeleteAccount.mockResolvedValue({
        ok: false,
        message: 'Terlalu banyak percobaan. Tunggu sebentar lalu coba lagi.',
        error: apiError(429, 'tooManyRequests'),
      })
      await user.type(within(dialog).getByLabelText('Kata sandi'), 'x')
      await user.click(
        within(dialog).getByRole('button', { name: 'Hapus akun permanen' }),
      )

      expect(await within(dialog).findByRole('alert')).toHaveTextContent(
        'Terlalu banyak percobaan',
      )
      expect(within(dialog).getByLabelText('Kata sandi')).not.toBeInvalid()
    })

    it('sukses: kirim sandi lalu muat ulang ke layar masuk dengan penanda akun dihapus', async () => {
      const { user, dialog } = await openDeleteDialog()

      mockDeleteAccount.mockResolvedValue({ ok: true, data: undefined })
      await user.type(within(dialog).getByLabelText('Kata sandi'), 'rahasia123')
      await user.click(
        within(dialog).getByRole('button', { name: 'Hapus akun permanen' }),
      )

      await waitFor(() =>
        expect(toSignIn).toHaveBeenCalledWith({ accountDeleted: true }),
      )
      expect(mockDeleteAccount).toHaveBeenCalledWith('rahasia123')
    })

    it('batal menutup dialog dan mengosongkan sandi', async () => {
      const { user, dialog } = await openDeleteDialog()

      await user.type(within(dialog).getByLabelText('Kata sandi'), 'rahasia')
      await user.click(within(dialog).getByRole('button', { name: 'Batal' }))
      await user.click(screen.getByRole('button', { name: /Hapus akun/ }))

      expect(screen.getByLabelText('Kata sandi')).toHaveValue('')
    })
  })

  it('tanpa pengguna sesi (sedang keluar) tidak menampilkan apa pun', async () => {
    authStore.getState().clear('anonymous')
    await renderPage()

    expect(
      screen.queryByRole('heading', { name: 'Profil' }),
    ).not.toBeInTheDocument()
  })
})
