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
  it('membuat skema v1 lengkap dengan key dan index', async () => {
    const db = await getDb()

    expect(db.name).toBe('batas-harian')
    expect(db.version).toBe(1)
    expect(Array.from(db.objectStoreNames).sort()).toEqual([
      'accounts',
      'categories',
      'kv',
      'outbox',
    ])

    const tx = db.transaction(['accounts', 'categories', 'outbox', 'kv'])

    expect(tx.objectStore('accounts').keyPath).toBe('id')
    expect(tx.objectStore('categories').keyPath).toBe('id')
    expect(tx.objectStore('categories').index('kind').keyPath).toBe('kind')
    expect(tx.objectStore('outbox').keyPath).toBe('clientId')
    expect(Array.from(tx.objectStore('outbox').indexNames).sort()).toEqual([
      'createdAt',
      'status',
    ])
    expect(tx.objectStore('kv').keyPath).toBeNull()
    await tx.done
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
