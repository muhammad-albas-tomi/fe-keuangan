import '../db/structured-clone'
import 'fake-indexeddb/auto'
import { deleteDB } from 'idb'

import { closeDb } from '#/lib/db/database'
import { enqueue } from '#/lib/db/outbox'
import {
  OWNER_KEY,
  SESSION_USER_KEY,
  cacheSessionUser,
  ensureOwner,
  getCachedSessionUser,
  wipeLocalData,
} from '#/lib/db/owner'
import { DB_NAME } from '#/lib/db/schema'
import { getAll, kvGet, kvSet, put } from '#/lib/db/stores'
import type { AccountDto } from '#/types/api/account'

import { makeUser } from '../auth/fixtures'

import { makeTransactionInput } from './fixtures'

const account: AccountDto = {
  id: 'acc-1',
  name: 'Dompet',
  type: 'cash',
  icon: 'wallet',
  openingBalance: 50_000,
  balance: 50_000,
  archivedAt: null,
  createdAt: '2026-12-21T03:00:00.000Z',
  updatedAt: '2026-12-21T03:00:00.000Z',
}

async function seedLocalData() {
  await put('accounts', account)
  await kvSet('cache.sample', { hash: 'x' })
  await enqueue({
    entity: 'transaction',
    id: 'trx-1',
    baseVersion: null,
    data: makeTransactionInput({ amount: 1 }),
  })
}

afterEach(async () => {
  await closeDb()
  await deleteDB(DB_NAME)
})

describe('lib/db/owner', () => {
  describe('ensureOwner', () => {
    it('perangkat baru: mencatat pemilik tanpa menghapus apa pun yang valid', async () => {
      await expect(ensureOwner('user-a')).resolves.toBe(true)

      expect(await kvGet<string>(OWNER_KEY)).toBe('user-a')
    })

    it('pemilik sama: data lokal (cache, antrean, kv) dipertahankan', async () => {
      await ensureOwner('user-a')
      await seedLocalData()

      await expect(ensureOwner('user-a')).resolves.toBe(false)

      expect(await getAll('accounts')).toEqual([account])
      expect(await kvGet('cache.sample')).toEqual({ hash: 'x' })
    })

    it('pengguna lain: SEMUA store dikosongkan sebelum pemilik baru dicatat', async () => {
      await ensureOwner('user-a')
      await seedLocalData()
      await cacheSessionUser(makeUser({ id: 'user-a' }))

      await expect(ensureOwner('user-b')).resolves.toBe(true)

      expect(await getAll('accounts')).toEqual([])
      expect(await kvGet('cache.sample')).toBeUndefined()
      expect(await kvGet(SESSION_USER_KEY)).toBeUndefined()
      expect(await kvGet<string>(OWNER_KEY)).toBe('user-b')

      const { getDb } = await import('#/lib/db/database')

      expect(await (await getDb()).count('outbox')).toBe(0)
    })

    it('data tanpa pemilik tercatat dianggap milik orang lain dan dikosongkan', async () => {
      await seedLocalData()

      await expect(ensureOwner('user-a')).resolves.toBe(true)

      expect(await getAll('accounts')).toEqual([])
    })
  })

  describe('cache profil sesi', () => {
    it('disimpan untuk pemilik dan dibaca kembali', async () => {
      const user = makeUser({ id: 'user-a' })

      await ensureOwner('user-a')
      await cacheSessionUser(user)

      expect(await getCachedSessionUser()).toEqual(user)
    })

    it('tidak ditulis untuk pengguna yang bukan pemilik tercatat', async () => {
      await ensureOwner('user-a')
      await cacheSessionUser(makeUser({ id: 'user-b' }))

      expect(await getCachedSessionUser()).toBeUndefined()
    })

    it('cache yang tidak cocok dengan pemilik tidak dikembalikan', async () => {
      await ensureOwner('user-a')
      await kvSet(SESSION_USER_KEY, makeUser({ id: 'user-b' }))

      expect(await getCachedSessionUser()).toBeUndefined()
    })
  })

  it('wipeLocalData mengosongkan semuanya termasuk pemilik', async () => {
    await ensureOwner('user-a')
    await seedLocalData()

    await wipeLocalData()

    expect(await getAll('accounts')).toEqual([])
    expect(await kvGet(OWNER_KEY)).toBeUndefined()
    expect(await kvGet('cache.sample')).toBeUndefined()
  })
})
