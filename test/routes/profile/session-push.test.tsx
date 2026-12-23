import '../../lib/db/structured-clone'
import 'fake-indexeddb/auto'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { deleteDB } from 'idb'

import { deleteAccountAction, signOutAction } from '#/lib/auth'
import { closeDb } from '#/lib/db/database'
import { ensureOwner } from '#/lib/db/owner'
import { DB_NAME } from '#/lib/db/schema'
import { unregisterPushSubscription } from '#/lib/notifications/api'
import { profileNavigation } from '#/lib/profile/navigation'
import { SESSION_END_SERVER_TIMEOUT_MS, enablePush } from '#/lib/pwa/push'
import { DeleteAccountSection } from '#/routes/(authenticated)/profile/-components/delete-account-section'
import { SignOutSection } from '#/routes/(authenticated)/profile/-components/sign-out-section'

import {
  VAPID_KEY,
  installFakePush,
  uninstallFakePush,
} from '../../lib/pwa/fake-push'

jest.mock('#/lib/auth', () => ({
  ...jest.requireActual<object>('#/lib/auth'),
  signOutAction: jest.fn(),
  deleteAccountAction: jest.fn(),
}))
jest.mock('#/lib/db/outbox', () => ({
  countPending: () => Promise.resolve(0),
}))
jest.mock('#/lib/notifications/api', () => ({
  registerPushSubscription: jest.fn(() =>
    Promise.resolve({
      id: 'sub-1',
      endpoint: 'x',
      userAgent: null,
      createdAt: '2026-12-23T03:00:00.000Z',
    }),
  ),
  unregisterPushSubscription: jest.fn(),
}))

const mockSignOut = jest.mocked(signOutAction)
const mockDeleteAccount = jest.mocked(deleteAccountAction)
const mockUnregister = jest.mocked(unregisterPushSubscription)

const USER_ID = '11111111-1111-4111-8111-111111111111'

/** Perangkat dengan notifikasi aktif untuk akun sesi. */
async function activePush() {
  const browser = installFakePush({ permission: 'granted' })

  await enablePush(VAPID_KEY)

  const subscription = browser.subscription

  if (!subscription) throw new Error('langganan tidak dibuat')

  return { browser, subscription }
}

async function openSignOutDialog() {
  render(<SignOutSection online />)
  await userEvent.click(screen.getByRole('button', { name: 'Keluar' }))

  const buttons = await screen.findAllByRole('button', { name: 'Keluar' })

  return buttons[buttons.length - 1]
}

describe('profil: notifikasi saat sesi berakhir', () => {
  let toSignIn: jest.SpyInstance

  beforeEach(async () => {
    jest.clearAllMocks()
    mockSignOut.mockResolvedValue(undefined)
    mockUnregister.mockResolvedValue(undefined)
    toSignIn = jest
      .spyOn(profileNavigation, 'toSignIn')
      .mockImplementation(() => undefined)
    await ensureOwner(USER_ID)
  })

  afterEach(async () => {
    jest.useRealTimers()
    jest.restoreAllMocks()
    uninstallFakePush()
    await closeDb()
    await deleteDB(DB_NAME)
  })

  it('keluar: langganan dihapus di server lalu di peramban, sebelum keluar', async () => {
    const { subscription } = await activePush()
    const confirm = await openSignOutDialog()

    await userEvent.click(confirm)

    await waitFor(() => expect(mockSignOut).toHaveBeenCalledTimes(1))
    expect(toSignIn).toHaveBeenCalledWith()
    expect(mockUnregister).toHaveBeenCalledWith(subscription.endpoint)

    const [deleted] = mockUnregister.mock.invocationCallOrder
    const [revoked] = subscription.unsubscribe.mock.invocationCallOrder
    const [signedOut] = mockSignOut.mock.invocationCallOrder

    expect(deleted).toBeLessThan(revoked)
    expect(revoked).toBeLessThan(signedOut)
  })

  it('keluar saat server gagal: tetap dicabut di peramban dan tetap keluar', async () => {
    const { browser } = await activePush()

    mockUnregister.mockRejectedValue(new Error('500'))

    await userEvent.click(await openSignOutDialog())

    await waitFor(() => expect(mockSignOut).toHaveBeenCalledTimes(1))
    expect(browser.subscription).toBeNull()
    expect(toSignIn).toHaveBeenCalledTimes(1)
  })

  it('keluar saat server lambat: keluar tidak tertahan lebih dari batas waktu', async () => {
    const { browser } = await activePush()

    mockUnregister.mockReturnValue(new Promise(() => undefined))

    const confirm = await openSignOutDialog()

    jest.useFakeTimers()
    fireEvent.click(confirm)

    await act(async () => {
      await jest.advanceTimersByTimeAsync(SESSION_END_SERVER_TIMEOUT_MS - 1)
    })
    expect(mockSignOut).not.toHaveBeenCalled()

    await act(async () => {
      await jest.advanceTimersByTimeAsync(1)
    })

    expect(mockSignOut).toHaveBeenCalledTimes(1)
    expect(browser.subscription).toBeNull()
  })

  it('hapus akun berhasil: langganan dicabut di peramban tanpa memanggil server', async () => {
    const { browser } = await activePush()

    mockDeleteAccount.mockResolvedValue({ ok: true, data: undefined })
    render(<DeleteAccountSection online />)

    await userEvent.click(screen.getByRole('button', { name: 'Hapus akun…' }))
    await userEvent.type(
      await screen.findByLabelText('Kata sandi'),
      'rahasia123',
    )
    await userEvent.click(
      screen.getByRole('button', { name: 'Hapus akun permanen' }),
    )

    await waitFor(() => expect(toSignIn).toHaveBeenCalledTimes(1))
    expect(mockDeleteAccount).toHaveBeenCalledWith('rahasia123')
    expect(browser.subscription).toBeNull()
    expect(mockUnregister).not.toHaveBeenCalled()
    expect(toSignIn).toHaveBeenCalledWith({ accountDeleted: true })
  })
})
