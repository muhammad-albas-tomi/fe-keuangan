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
  putMany,
  remove,
  replaceAll,
} from '#/lib/db/stores'
import type { AccountDto } from '#/types/api/account'
import type { CategoryDto } from '#/types/api/category'

import { makeGoal, makeTransaction, makeTransactionInput } from './fixtures'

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

  it('putMany menulis semua baris sekaligus dan menimpa versi lama', async () => {
    await put('transactions', makeTransaction({ id: 'tx-1', amount: 1 }))

    await putMany('transactions', [
      makeTransaction({ id: 'tx-1', amount: 2, version: 2 }),
      makeTransaction({ id: 'tx-2', deletedAt: '2026-12-21T04:00:00.000Z' }),
    ])
    await putMany('transactions', [])

    expect(await getAll('transactions')).toEqual([
      makeTransaction({ id: 'tx-1', amount: 2, version: 2 }),
      makeTransaction({ id: 'tx-2', deletedAt: '2026-12-21T04:00:00.000Z' }),
    ])
  })

  it('indeks transaksi mencari per tanggal, akun, akun tujuan, dan kategori', async () => {
    await putMany('transactions', [
      makeTransaction({ id: 'tx-1' }),
      makeTransaction({
        id: 'tx-2',
        type: 'transfer',
        accountId: 'acc-1',
        toAccountId: 'acc-2',
        categoryId: null,
        occurredOn: '2026-12-22',
      }),
    ])

    const db = await getDb()
    const ids = (rows: { id: string }[]) => rows.map((row) => row.id)

    expect(
      ids(await db.getAllFromIndex('transactions', 'occurredOn', '2026-12-22')),
    ).toEqual(['tx-2'])
    expect(
      ids(await db.getAllFromIndex('transactions', 'accountId', 'acc-1')),
    ).toEqual(['tx-1', 'tx-2'])
    expect(
      ids(await db.getAllFromIndex('transactions', 'toAccountId', 'acc-2')),
    ).toEqual(['tx-2'])
    expect(
      ids(await db.getAllFromIndex('transactions', 'categoryId', 'cat-1')),
    ).toEqual(['tx-1'])
    // Nilai null tidak diindeks, jadi tidak muncul sebagai kunci apa pun.
    expect(await db.count('transactions')).toBe(2)
    expect(await db.countFromIndex('transactions', 'toAccountId')).toBe(1)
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
    await put('transactions', makeTransaction())
    await put('goals', makeGoal())
    await kvSet('cache.sample', { hash: 'x' })
    await enqueue({
      entity: 'transaction',
      id: 'tx-1',
      baseVersion: null,
      data: makeTransactionInput(),
    })

    await clearAllUserData()

    const db = await getDb()

    expect(await db.count('accounts')).toBe(0)
    expect(await db.count('categories')).toBe(0)
    expect(await db.count('transactions')).toBe(0)
    expect(await db.count('goals')).toBe(0)
    expect(await db.count('outbox')).toBe(0)
    expect(await db.count('kv')).toBe(0)
  })
})
