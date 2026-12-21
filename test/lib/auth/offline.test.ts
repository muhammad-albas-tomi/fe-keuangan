import '../db/structured-clone'
import 'fake-indexeddb/auto'
import { deleteDB } from 'idb'

import { openOffline } from '#/lib/auth/offline'
import { authStore, defaultInitState } from '#/lib/auth/store'
import { closeDb } from '#/lib/db/database'
import {
  cacheSessionUser,
  ensureOwner,
  getCachedSessionUser,
} from '#/lib/db/owner'
import { DB_NAME } from '#/lib/db/schema'

import { makeSession, makeUser } from './fixtures'

jest.mock('#/lib/db/owner', () => {
  const actual = jest.requireActual<object>('#/lib/db/owner')

  return {
    ...actual,
    getCachedSessionUser: jest.fn(
      (actual as { getCachedSessionUser: () => Promise<unknown> })
        .getCachedSessionUser,
    ),
  }
})

const user = makeUser({ id: 'user-a' })

beforeEach(() => {
  authStore.setState(defaultInitState)
})

afterEach(async () => {
  jest.restoreAllMocks()
  await closeDb()
  await deleteDB(DB_NAME)
})

describe('openOffline', () => {
  it('profil cache ada: memasang profil, status tetap offline tanpa token', async () => {
    await ensureOwner(user.id)
    await cacheSessionUser(user)
    authStore.getState().markOffline()

    await expect(openOffline()).resolves.toBe(true)

    expect(authStore.getState()).toMatchObject({
      status: 'offline',
      accessToken: null,
      user,
    })
  })

  it('tanpa profil cache: tidak boleh dibuka dan tidak ada pengguna terpasang', async () => {
    authStore.getState().markOffline()

    await expect(openOffline()).resolves.toBe(false)

    expect(authStore.getState().user).toBeNull()
  })

  it('penyimpanan tidak terbaca: tidak boleh dibuka', async () => {
    jest.mocked(getCachedSessionUser).mockRejectedValueOnce(new Error('rusak'))

    await expect(openOffline()).resolves.toBe(false)
  })

  it('restoreOfflineUser tidak menimpa pengguna yang sudah ada atau status lain', () => {
    authStore.getState().setSession(makeSession('t', { id: 'lain' }))
    authStore.getState().restoreOfflineUser(user)

    expect(authStore.getState().user?.id).toBe('lain')

    authStore.setState({ ...defaultInitState, status: 'anonymous' })
    authStore.getState().restoreOfflineUser(user)

    expect(authStore.getState().user).toBeNull()
  })
})
