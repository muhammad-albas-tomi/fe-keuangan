import { fireEvent, screen, waitFor } from '@testing-library/react'

import type { RefreshResult } from '#/lib/auth'
import { authStore, defaultInitState } from '#/lib/auth/store'

import { makeSession } from '../../lib/auth/fixtures'
import {
  failure,
  networkFailure,
  renderAt,
  submit,
  successResult,
  typeInto,
} from './helpers'

const mockRegisterAction = jest.fn()
const mockRefreshSession = jest.fn<Promise<RefreshResult>, []>()

jest.mock('#/lib/auth', () => ({
  ...jest.requireActual<object>('#/lib/auth'),
  registerAction: (...args: Array<unknown>) => mockRegisterAction(...args),
  refreshSession: () => mockRefreshSession(),
}))
jest.mock('@sentry/react', () => ({ captureException: jest.fn() }))
jest.mock('@tanstack/react-router-devtools', () => ({
  TanStackRouterDevtoolsPanel: () => null,
}))

function fillValid() {
  typeInto('Email', 'budi@example.com')
  typeInto('Username', 'budi')
  typeInto('Nama', 'Budi Santoso')
  typeInto('Kata sandi', 'rahasia123')
}

describe('layar daftar', () => {
  beforeEach(() => {
    authStore.setState({ ...defaultInitState, status: 'anonymous' })
    mockRegisterAction.mockReset()
    mockRefreshSession.mockReset()
  })

  it('menampilkan empat field dengan petunjuk username; tombol mati saat kosong', async () => {
    await renderAt('/sign-up')

    expect(screen.getByRole('heading', { name: 'Buat akun' })).toBeVisible()
    expect(screen.getByLabelText('Email')).toBeVisible()
    expect(screen.getByLabelText('Username')).toHaveAccessibleDescription(
      /3–30 karakter/,
    )
    expect(screen.getByLabelText('Nama')).toBeVisible()
    expect(screen.getByLabelText('Kata sandi')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Daftar' })).toBeDisabled()
    expect(screen.queryByText(/google/i)).not.toBeInTheDocument()
  })

  it('username otomatis huruf kecil saat mengetik', async () => {
    await renderAt('/sign-up')

    typeInto('Username', 'BudI.S')

    expect(screen.getByLabelText('Username')).toHaveValue('budi.s')
  })

  it('validasi klien: error per field, fokus ke field pertama, API tidak dipanggil', async () => {
    await renderAt('/sign-up')
    typeInto('Email', 'bukan-email')
    typeInto('Username', 'ab')
    typeInto('Nama', 'Budi')
    typeInto('Kata sandi', '1234567')
    await submit()

    expect(screen.getByLabelText('Email')).toHaveAccessibleDescription(
      'Format email tidak valid.',
    )
    expect(screen.getByLabelText('Username')).toBeInvalid()
    expect(screen.getByLabelText('Kata sandi')).toHaveAccessibleDescription(
      /Kata sandi minimal 8 karakter\./,
    )
    expect(screen.getByLabelText('Nama')).toBeValid()
    expect(screen.getByLabelText('Email')).toHaveFocus()
    expect(mockRegisterAction).not.toHaveBeenCalled()
  })

  it('mengetik di field menghapus error field itu saja', async () => {
    await renderAt('/sign-up')
    typeInto('Email', 'bukan-email')
    typeInto('Username', 'ab')
    typeInto('Nama', 'Budi')
    typeInto('Kata sandi', 'rahasia123')
    await submit()

    typeInto('Email', 'budi@example.com')

    expect(screen.getByLabelText('Email')).toBeValid()
    expect(screen.getByLabelText('Username')).toBeInvalid()
  })

  it('sukses: kirim nilai ternormalisasi lalu ke redirect', async () => {
    mockRegisterAction.mockImplementation(async () => {
      authStore.getState().setSession(makeSession('access'))

      return successResult
    })
    const router = await renderAt('/sign-up?redirect=%2F%3Faksi%3Dcatat')

    typeInto('Email', ' Budi@Example.com ')
    typeInto('Username', 'Budi')
    typeInto('Nama', ' Budi Santoso ')
    typeInto('Kata sandi', 'rahasia123')
    await submit()

    expect(mockRegisterAction).toHaveBeenCalledWith({
      email: 'Budi@Example.com',
      username: 'budi',
      name: 'Budi Santoso',
      password: 'rahasia123',
    })
    await waitFor(() => {
      expect(router.state.location.href).toBe('/?aksi=catat')
    })
  })

  it('redirect eksternal diabaikan: sukses ke /', async () => {
    mockRegisterAction.mockImplementation(async () => {
      authStore.getState().setSession(makeSession('access'))

      return successResult
    })
    const router = await renderAt(
      `/sign-up?redirect=${encodeURIComponent('//evil.example')}`,
    )

    expect(router.state.location.search).toEqual({})
    fillValid()
    await submit()

    await waitFor(() => {
      expect(router.state.location.href).toBe('/')
    })
  })

  it('409 emailTaken tampil di field email, fokus ke sana', async () => {
    mockRegisterAction.mockResolvedValueOnce(
      failure(
        409,
        'conflict',
        [{ code: 'emailTaken', detail: 'Email already taken', attr: 'email' }],
        'Email sudah terdaftar.',
      ),
    )
    await renderAt('/sign-up')
    fillValid()
    await submit()

    const email = screen.getByLabelText('Email')

    await waitFor(() => {
      expect(email).toHaveAccessibleDescription('Email sudah terdaftar.')
    })
    expect(email).toHaveFocus()
    expect(screen.getByLabelText('Username')).toBeValid()
    expect(screen.getByRole('button', { name: 'Daftar' })).toBeEnabled()
  })

  it('409 usernameTaken tampil di field username', async () => {
    mockRegisterAction.mockResolvedValueOnce(
      failure(
        409,
        'conflict',
        [{ code: 'usernameTaken', detail: 'x', attr: 'username' }],
        'Username sudah dipakai.',
      ),
    )
    await renderAt('/sign-up')
    fillValid()
    await submit()

    const username = screen.getByLabelText('Username')

    await waitFor(() => {
      expect(username).toHaveAccessibleDescription(/Username sudah dipakai\./)
    })
    expect(screen.getByLabelText('Email')).toBeValid()
  })

  it('429 dan jaringan tampil sebagai pesan form', async () => {
    mockRegisterAction.mockResolvedValueOnce(
      failure(
        429,
        'throttled',
        [{ code: 'tooManyRequests', detail: 'x', attr: null }],
        'Terlalu banyak percobaan. Tunggu sebentar lalu coba lagi.',
      ),
    )
    await renderAt('/sign-up')
    fillValid()
    await submit()

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Terlalu banyak percobaan.',
    )

    mockRegisterAction.mockResolvedValueOnce(
      networkFailure('Tidak dapat terhubung ke server.'),
    )
    await submit()

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Tidak dapat terhubung ke server.',
      )
    })
    expect(screen.getByLabelText('Kata sandi')).toHaveValue('rahasia123')
  })

  it('tautan Masuk membawa redirect', async () => {
    const router = await renderAt('/sign-up?redirect=%2Fakun')

    fireEvent.click(screen.getByRole('link', { name: 'Masuk' }))

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Masuk' })).toBeVisible()
    })
    expect(router.state.location.pathname).toBe('/sign-in')
    expect(router.state.location.search).toEqual({ redirect: '/akun' })
  })
})
