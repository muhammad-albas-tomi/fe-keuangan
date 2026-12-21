import './structured-clone'
import 'fake-indexeddb/auto'
import { deleteDB } from 'idb'

import { closeDb, getDb } from '#/lib/db/database'
import { enqueue } from '#/lib/db/outbox'
import { DB_NAME } from '#/lib/db/schema'
import {
  clearAllUserData,
  getAll,
  kvDelete,
  kvGet,
  kvSet,
  put,
  remove,
  replaceAll,
} from '#/lib/db/stores'
import type { AccountDto } from '#/types/api/account'
import type { CategoryDto } from '#/types/api/category'

function makeAccount(overrides: Partial<AccountDto> = {}): AccountDto {
  return {
    id: 'acc-1',
    name: 'Dompet',
    type: 'cash',
    icon: 'wallet',
    openingBalance: 50_000,
    balance: 50_000,
    archivedAt: null,
    createdAt: '2026-12-21T03:00:00.000Z',
    updatedAt: '2026-12-21T03:00:00.000Z',
    ...overrides,
  }
}

function makeCategory(overrides: Partial<CategoryDto> = {}): CategoryDto {
  return {
    id: 'cat-1',
    name: 'Makan',
    kind: 'flexible',
    monthlyLimit: null,
    archivedAt: null,
    createdAt: '2026-12-21T03:00:00.000Z',
    updatedAt: '2026-12-21T03:00:00.000Z',
    ...overrides,
  }
}

afterEach(async () => {
  await closeDb()
  await deleteDB(DB_NAME)
})

describe('lib/db/stores', () => {
  it('put menimpa baris dengan id sama dan remove menghapusnya', async () => {
    await put('accounts', makeAccount())
    await put('accounts', makeAccount({ name: 'Dompet utama' }))
    await put('accounts', makeAccount({ id: 'acc-2', type: 'bank' }))

    expect(await getAll('accounts')).toEqual([
      makeAccount({ name: 'Dompet utama' }),
      makeAccount({ id: 'acc-2', type: 'bank' }),
    ])

    await remove('accounts', 'acc-1')

    expect(await getAll('accounts')).toEqual([
      makeAccount({ id: 'acc-2', type: 'bank' }),
    ])
  })

  it('replaceAll membuang baris lama yang tidak ada di data baru', async () => {
    await put('categories', makeCategory({ id: 'cat-lama' }))

    await replaceAll('categories', [
      makeCategory({ id: 'cat-1' }),
      makeCategory({ id: 'cat-2', kind: 'fixed', monthlyLimit: 100_000 }),
    ])

    expect((await getAll('categories')).map((category) => category.id)).toEqual(
      ['cat-1', 'cat-2'],
    )

    const db = await getDb()
    const fixed = await db.getAllFromIndex('categories', 'kind', 'fixed')

    expect(fixed.map((category) => category.id)).toEqual(['cat-2'])
  })

  it('replaceAll dengan daftar kosong mengosongkan store', async () => {
    await put('accounts', makeAccount())

    await replaceAll('accounts', [])

    expect(await getAll('accounts')).toEqual([])
  })

  it('kvGet/kvSet/kvDelete menyimpan nilai apa adanya', async () => {
    expect(await kvGet('session.user')).toBeUndefined()

    await kvSet('session.user', { id: 'u-1', username: 'budi' })

    expect(await kvGet<{ id: string }>('session.user')).toEqual({
      id: 'u-1',
      username: 'budi',
    })

    await kvDelete('session.user')

    expect(await kvGet('session.user')).toBeUndefined()
  })

  it('clearAllUserData mengosongkan semua store', async () => {
    await put('accounts', makeAccount())
    await put('categories', makeCategory())
    await kvSet('cache.sample', { hash: 'x' })
    await enqueue({
      entity: 'transaction',
      id: 'tx-1',
      baseVersion: null,
      data: { amount: 10_000 },
    })

    await clearAllUserData()

    const db = await getDb()

    expect(await db.count('accounts')).toBe(0)
    expect(await db.count('categories')).toBe(0)
    expect(await db.count('outbox')).toBe(0)
    expect(await db.count('kv')).toBe(0)
  })
})
