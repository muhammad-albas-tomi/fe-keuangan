import { act, fireEvent, screen, waitFor } from '@testing-library/react'

import { NETWORK_ERROR_MESSAGE } from '#/lib/auth'
import type { RefreshResult } from '#/lib/auth'
import { authStore, defaultInitState } from '#/lib/auth/store'

import { makeSession } from '../../lib/auth/fixtures'
import { failure, renderAt, submit, successResult, typeInto } from './helpers'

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

function loginSucceeds() {
  mockLoginAction.mockImplementation(async () => {
    authStore.getState().setSession(makeSession('access'))

    return successResult
  })
}

describe('layar masuk', () => {
  beforeEach(() => {
    authStore.setState({ ...defaultInitState, status: 'anonymous' })
    mockLoginAction.mockReset()
    mockRefreshSession.mockReset()
  })

  it('menampilkan form langsung dengan judul app, tanpa Google', async () => {
    await renderAt('/sign-in')

    expect(screen.getByText('Batas Harian')).toBeVisible()
    expect(screen.getByRole('heading', { name: 'Masuk' })).toBeVisible()
    expect(screen.getByLabelText('Email atau username')).toBeVisible()
    expect(screen.getByLabelText('Kata sandi')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Masuk' })).toBeDisabled()
    expect(screen.queryByText(/google/i)).not.toBeInTheDocument()
  })

  it('tombol aktif setelah dua field terisi; identifier di-trim', async () => {
    loginSucceeds()
    await renderAt('/sign-in')

    typeInto('Email atau username', '  Budi  ')
    expect(screen.getByRole('button', { name: 'Masuk' })).toBeDisabled()
    typeInto('Kata sandi', 'rahasia')
    expect(screen.getByRole('button', { name: 'Masuk' })).toBeEnabled()
    await submit()

    expect(mockLoginAction).toHaveBeenCalledWith({
      identifier: 'Budi',
      password: 'rahasia',
    })
  })

  it('sukses kembali ke redirect internal', async () => {
    loginSucceeds()
    const router = await renderAt('/sign-in?redirect=%2F%3Faksi%3Dcatat')

    typeInto('Email atau username', 'budi')
    typeInto('Kata sandi', 'rahasia')
    await submit()

    await waitFor(() => {
      expect(router.state.location.href).toBe('/?aksi=catat')
    })
  })

  it('gagal 401: pesan tampil, tombol aktif lagi, sandi tetap terisi', async () => {
    mockLoginAction.mockResolvedValueOnce(
      failure(
        401,
        'unauthorized',
        [{ code: 'invalidCredentials', detail: 'x', attr: null }],
        'Email/username atau kata sandi salah.',
      ),
    )
    await renderAt('/sign-in')

    typeInto('Email atau username', 'budi')
    typeInto('Kata sandi', 'salah')
    await submit()

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Email/username atau kata sandi salah.',
    )
    expect(screen.getByRole('button', { name: 'Masuk' })).toBeEnabled()
    expect(screen.getByLabelText('Kata sandi')).toHaveValue('salah')
  })

  it('pesan error hilang saat mengirim ulang', async () => {
    mockLoginAction.mockResolvedValueOnce(
      failure(
        429,
        'throttled',
        [{ code: 'tooManyRequests', detail: 'x', attr: null }],
        'Terlalu banyak percobaan. Tunggu sebentar lalu coba lagi.',
      ),
    )
    await renderAt('/sign-in')
    typeInto('Email atau username', 'budi')
    typeInto('Kata sandi', 'salah')
    await submit()
    expect(await screen.findByRole('alert')).toBeVisible()

    let resolveLogin: (value: unknown) => void = () => {}

    mockLoginAction.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveLogin = resolve
      }),
    )
    await submit()

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByTestId('submit-button')).toBeDisabled()
    expect(screen.getByTestId('submit-button')).toHaveAttribute(
      'aria-busy',
      'true',
    )

    await act(async () => {
      resolveLogin(successResult)
    })
  })

  it('kirim ganda saat proses berjalan hanya memanggil API sekali', async () => {
    mockLoginAction.mockReturnValue(new Promise(() => {}))
    await renderAt('/sign-in')
    typeInto('Email atau username', 'budi')
    typeInto('Kata sandi', 'rahasia')

    await act(async () => {
      fireEvent.submit(screen.getByTestId('submit-button').closest('form')!)
      fireEvent.submit(screen.getByTestId('submit-button').closest('form')!)
    })

    expect(mockLoginAction).toHaveBeenCalledTimes(1)
  })

  it('tombol mata menampilkan dan menyembunyikan sandi', async () => {
    await renderAt('/sign-in')
    const input = screen.getByLabelText('Kata sandi')
    const toggle = screen.getByRole('button', { name: 'Tampilkan kata sandi' })

    expect(input).toHaveAttribute('type', 'password')
    expect(toggle).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(toggle)
    expect(input).toHaveAttribute('type', 'text')
    expect(toggle).toHaveAttribute('aria-pressed', 'true')
  })

  it('tautan Daftar membawa redirect yang valid saja', async () => {
    const router = await renderAt('/sign-in?redirect=%2Fakun')

    fireEvent.click(screen.getByRole('link', { name: 'Daftar' }))

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Buat akun' })).toBeVisible()
    })
    expect(router.state.location.pathname).toBe('/sign-up')
    expect(router.state.location.search).toEqual({ redirect: '/akun' })
  })

  it('offline=1 menampilkan pesan jaringan sebagai status', async () => {
    await renderAt('/sign-in?offline=1')

    expect(screen.getByRole('status')).toHaveTextContent(NETWORK_ERROR_MESSAGE)
  })

  it('deleted=1 menampilkan pesan akun dihapus (mengalahkan offline)', async () => {
    await renderAt('/sign-in?deleted=1&offline=1')

    expect(screen.getByRole('status')).toHaveTextContent(
      'Akunmu sudah dihapus. Semua datamu telah dihapus dari server dan perangkat ini.',
    )
  })
})
