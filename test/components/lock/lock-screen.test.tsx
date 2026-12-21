import '../../lib/db/structured-clone'
import 'fake-indexeddb/auto'
import { webcrypto } from 'node:crypto'
import { TextEncoder } from 'node:util'

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { deleteDB } from 'idb'

import {
  FORCED_SIGN_OUT_TIMEOUT_MS,
  LockScreen,
} from '#/components/lock/lock-screen'
import { signOutAction } from '#/lib/auth'
import { authStore, defaultInitState } from '#/lib/auth/store'
import { closeDb } from '#/lib/db/database'
import { DB_NAME } from '#/lib/db/schema'
import { kvGet, kvSet } from '#/lib/db/stores'
import { lockNavigation } from '#/lib/lock/navigation'
import { PIN_KV_KEY, getPinStatus, setPin, verifyPin } from '#/lib/lock/pin'
import type * as PinModule from '#/lib/lock/pin'
import type { PinRecord } from '#/lib/lock/pin'
import { defaultLockState, lockStore } from '#/lib/lock/store'

// jsdom tidak punya `crypto.subtle` dan `TextEncoder`; pakai milik Node.
Object.defineProperty(globalThis, 'crypto', {
  value: webcrypto,
  configurable: true,
})
Object.defineProperty(globalThis, 'TextEncoder', {
  value: TextEncoder,
  configurable: true,
})

jest.mock('#/lib/auth', () => ({ signOutAction: jest.fn() }))
jest.mock('#/lib/lock/pin', () => {
  const actual = jest.requireActual<typeof PinModule>('#/lib/lock/pin')

  return {
    ...actual,
    verifyPin: jest.fn(actual.verifyPin),
    getPinStatus: jest.fn(actual.getPinStatus),
  }
})

const mockSignOut = jest.mocked(signOutAction)
const PIN = '135790'
const WRONG = '000000'

function setOnline(online: boolean) {
  Object.defineProperty(window.navigator, 'onLine', {
    value: online,
    configurable: true,
  })
}

async function typePin(pin: string) {
  for (const digit of pin) {
    await act(async () => {
      fireEvent.keyDown(document.body, { key: digit })
    })
  }
}

async function renderLocked() {
  await setPin(PIN)
  lockStore.setState({ locked: true, pinConfigured: true })

  render(<LockScreen />)
}

beforeEach(() => {
  setOnline(true)
  authStore.setState(defaultInitState)
  lockStore.setState(defaultLockState)
  mockSignOut.mockReset().mockResolvedValue(undefined)
  jest.spyOn(lockNavigation, 'toSignInPinLocked').mockImplementation()
  jest.spyOn(lockNavigation, 'toSignIn').mockImplementation()
})

afterEach(async () => {
  jest.useRealTimers()
  jest.restoreAllMocks()
  await closeDb()
  await deleteDB(DB_NAME)
})

describe('LockScreen', () => {
  it('judul kecil, PinPad, dan tombol Keluar sekunder', async () => {
    await renderLocked()

    expect(
      screen.getByRole('heading', { name: 'Aplikasi terkunci' }),
    ).toHaveFocus()
    expect(screen.getByRole('group', { name: 'Masukkan PIN' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'Keluar' })).toHaveClass(
      'border',
      'bg-transparent',
    )
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('PIN benar membuka gerbang dan mereset hitungan salah', async () => {
    await renderLocked()
    await typePin(WRONG)
    await screen.findByText('PIN salah. Sisa 4 percobaan.')
    await waitFor(() =>
      expect(screen.getByRole('button', { name: '1' })).toBeEnabled(),
    )

    await typePin(PIN)

    await waitFor(() => expect(lockStore.getState().locked).toBe(false))
    expect(await kvGet<PinRecord>(PIN_KV_KEY)).toMatchObject({
      failedAttempts: 0,
    })
    expect(mockSignOut).not.toHaveBeenCalled()
  })

  it('hitungan salah dari kunci sebelumnya ditampilkan sebagai sisa percobaan', async () => {
    await setPin(PIN)
    await kvSet(PIN_KV_KEY, {
      ...(await kvGet<PinRecord>(PIN_KV_KEY)),
      failedAttempts: 3,
    })

    render(<LockScreen />)

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Sisa 2 percobaan.',
    )
  })

  it('percobaan ke-5 yang salah: keluar tanpa menghapus data, lalu ke /sign-in', async () => {
    await renderLocked()
    await kvSet(PIN_KV_KEY, {
      ...(await kvGet<PinRecord>(PIN_KV_KEY)),
      failedAttempts: 4,
    })

    await typePin(WRONG)

    await waitFor(() =>
      expect(lockNavigation.toSignInPinLocked).toHaveBeenCalledTimes(1),
    )
    expect(mockSignOut).toHaveBeenCalledTimes(1)
    expect(mockSignOut).toHaveBeenCalledWith({ keepLocalData: true })
    expect(screen.getByRole('alert')).toHaveTextContent(
      /dikeluarkan dan perlu masuk lagi/,
    )
    expect(screen.getByRole('button', { name: '1' })).toBeDisabled()
    expect(lockStore.getState().locked).toBe(true)
  })

  it('PIN benar ditolak bila sudah terkunci (reason locked): keluar, tidak membuka', async () => {
    await setPin(PIN)
    await kvSet(PIN_KV_KEY, {
      ...(await kvGet<PinRecord>(PIN_KV_KEY)),
      failedAttempts: 5,
    })
    // Layar sempat muncul sebelum status terbaca: hanya `verifyPin` yang tahu.
    jest.mocked(getPinStatus).mockResolvedValueOnce({
      configured: true,
      failedAttempts: 0,
      locked: false,
    })
    render(<LockScreen />)
    await typePin(PIN)

    await waitFor(() =>
      expect(lockNavigation.toSignInPinLocked).toHaveBeenCalledTimes(1),
    )
    expect(lockStore.getState().locked).toBe(true)
    expect(mockSignOut).toHaveBeenCalledTimes(1)
  })

  it('logout yang menggantung tidak menahan pengguna: pindah setelah batas waktu', async () => {
    mockSignOut.mockReturnValue(new Promise(() => undefined))
    await setPin(PIN)
    await kvSet(PIN_KV_KEY, {
      ...(await kvGet<PinRecord>(PIN_KV_KEY)),
      failedAttempts: 5,
    })
    jest.useFakeTimers({ doNotFake: ['nextTick', 'queueMicrotask'] })

    render(<LockScreen />)
    // fake-indexeddb menjadwalkan lewat setTimeout, yang kini palsu.
    await act(async () => {
      await jest.advanceTimersByTimeAsync(100)
    })

    expect(mockSignOut).toHaveBeenCalledWith({ keepLocalData: true })
    expect(lockNavigation.toSignInPinLocked).not.toHaveBeenCalled()

    await act(async () => {
      await jest.advanceTimersByTimeAsync(FORCED_SIGN_OUT_TIMEOUT_MS)
    })

    expect(lockNavigation.toSignInPinLocked).toHaveBeenCalledTimes(1)
  })

  it('PIN tidak bisa diperiksa: pesan galat, pad bisa dipakai lagi', async () => {
    await renderLocked()
    jest.mocked(verifyPin).mockRejectedValueOnce(new Error('crypto'))

    await typePin(PIN)

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'PIN tidak bisa diperiksa di perangkat ini. Coba lagi.',
    )
    expect(screen.getByRole('button', { name: '1' })).toBeEnabled()
    expect(lockStore.getState().locked).toBe(true)
  })

  it('PIN hilang dari perangkat: pesan, tanpa membuka gerbang', async () => {
    await renderLocked()
    jest
      .mocked(verifyPin)
      .mockResolvedValueOnce({ ok: false, reason: 'missing' })

    await typePin(PIN)

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /PIN tidak ditemukan/,
    )
    expect(lockStore.getState().locked).toBe(true)
  })

  it('sesi offline: pemberitahuan baca-saja dan Keluar dinonaktifkan', async () => {
    setOnline(false)
    authStore.setState({ ...defaultInitState, status: 'offline' })

    await renderLocked()

    expect(screen.getByRole('status')).toHaveTextContent(
      /offline.*hanya bisa dibaca/,
    )
    expect(screen.getByRole('button', { name: 'Keluar' })).toBeDisabled()
    expect(screen.getByText(/Keluar butuh internet/)).toBeVisible()
  })

  it('Keluar manual meminta konfirmasi lalu menghapus data seperti biasa', async () => {
    const user = userEvent.setup()

    await renderLocked()
    await user.click(screen.getByRole('button', { name: 'Keluar' }))

    expect(
      screen.getByRole('alertdialog', { name: 'Keluar dari akun?' }),
    ).toBeVisible()
    expect(mockSignOut).not.toHaveBeenCalled()

    await user.click(
      screen.getAllByRole('button', { name: 'Keluar' }).at(-1) as HTMLElement,
    )

    await waitFor(() => expect(lockNavigation.toSignIn).toHaveBeenCalled())
    // Tanpa opsi: perilaku default menghapus data lokal.
    expect(mockSignOut).toHaveBeenCalledWith()
    expect(lockNavigation.toSignInPinLocked).not.toHaveBeenCalled()
  })
})
