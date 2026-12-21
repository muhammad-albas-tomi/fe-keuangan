import './structured-clone'
import 'fake-indexeddb/auto'
import { forceCloseDatabase } from 'fake-indexeddb'
import { deleteDB, openDB, unwrap } from 'idb'

import { closeDb, getDb } from '#/lib/db/database'
import { DB_NAME, DB_VERSION } from '#/lib/db/schema'

afterEach(async () => {
  await closeDb()
  await deleteDB(DB_NAME)
})

describe('lib/db/database', () => {
  it('membuat skema v2 lengkap dengan key dan index', async () => {
    const db = await getDb()

    expect(db.name).toBe('batas-harian')
    expect(db.version).toBe(2)
    expect(Array.from(db.objectStoreNames).sort()).toEqual([
      'accounts',
      'categories',
      'goals',
      'kv',
      'outbox',
      'transactions',
    ])

    const tx = db.transaction([
      'accounts',
      'categories',
      'goals',
      'outbox',
      'transactions',
      'kv',
    ])

    expect(tx.objectStore('accounts').keyPath).toBe('id')
    expect(tx.objectStore('categories').keyPath).toBe('id')
    expect(tx.objectStore('categories').index('kind').keyPath).toBe('kind')
    expect(tx.objectStore('goals').keyPath).toBe('id')
    expect(tx.objectStore('transactions').keyPath).toBe('id')
    expect(
      Array.from(tx.objectStore('transactions').indexNames).sort(),
    ).toEqual(['accountId', 'categoryId', 'occurredOn', 'toAccountId'])
    expect(tx.objectStore('outbox').keyPath).toBe('clientId')
    expect(Array.from(tx.objectStore('outbox').indexNames).sort()).toEqual([
      'createdAt',
      'status',
    ])
    expect(tx.objectStore('kv').keyPath).toBeNull()
    await tx.done
  })

  it('migrasi v1 → v2 menambah store baru dan mempertahankan data v1', async () => {
    // Meniru DB hasil rilis Sprint 1 (persis blok `oldVersion < 1`).
    const v1 = await openDB(DB_NAME, 1, {
      upgrade(db) {
        db.createObjectStore('accounts', { keyPath: 'id' })
        db.createObjectStore('categories', { keyPath: 'id' }).createIndex(
          'kind',
          'kind',
        )
        const outbox = db.createObjectStore('outbox', { keyPath: 'clientId' })
        outbox.createIndex('status', 'status')
        outbox.createIndex('createdAt', 'createdAt')
        db.createObjectStore('kv')
      },
    })
    const pending = { clientId: 'op-1', status: 'pending', createdAt: 'x' }

    await v1.put('accounts', { id: 'acc-1', name: 'Dompet' })
    await v1.put('categories', { id: 'cat-1', kind: 'fixed' })
    await v1.put('outbox', pending)
    await v1.put('kv', 'u-1', 'session.owner')
    v1.close()

    const db = await getDb()

    expect(db.version).toBe(2)
    expect(await db.get('accounts', 'acc-1')).toEqual({
      id: 'acc-1',
      name: 'Dompet',
    })
    expect(await db.getAllFromIndex('categories', 'kind', 'fixed')).toEqual([
      { id: 'cat-1', kind: 'fixed' },
    ])
    expect(await db.getAllFromIndex('outbox', 'status', 'pending')).toEqual([
      pending,
    ])
    expect(await db.get('kv', 'session.owner')).toBe('u-1')
    expect(await db.count('transactions')).toBe(0)
    expect(await db.count('goals')).toBe(0)
    expect(
      Array.from(db.transaction('transactions').store.indexNames).sort(),
    ).toEqual(['accountId', 'categoryId', 'occurredOn', 'toAccountId'])
  })

  it('melepas koneksi agar tab lain bisa menaikkan versi', async () => {
    await getDb()

    const newer = await openDB(DB_NAME, DB_VERSION + 1)

    expect(newer.version).toBe(DB_VERSION + 1)
    newer.close()
  })

  it('membuka ulang koneksi setelah browser menutupnya paksa', async () => {
    const first = await getDb()

    // Tipe fake-indexeddb keliru meminta konstruktor, padahal runtime-nya
    // menerima instance koneksi.
    forceCloseDatabase(
      unwrap(first) as unknown as Parameters<typeof forceCloseDatabase>[0],
    )

    const second = await getDb()

    expect(second).not.toBe(first)
    await second.put('kv', 'ok', 'probe')
    expect(await second.get('kv', 'probe')).toBe('ok')
  })

  it('tidak menyimpan kegagalan buka sehingga bisa dicoba lagi', async () => {
    const newer = await openDB(DB_NAME, DB_VERSION + 1)
    newer.close()

    await expect(getDb()).rejects.toMatchObject({ name: 'VersionError' })

    await deleteDB(DB_NAME)

    await expect(getDb()).resolves.toMatchObject({ version: DB_VERSION })
  })
})
