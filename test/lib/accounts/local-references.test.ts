import '../db/structured-clone'
import 'fake-indexeddb/auto'
import { deleteDB } from 'idb'

import { listLocallyReferencedAccountIds } from '#/lib/accounts/local-references'
import { closeDb } from '#/lib/db/database'
import { enqueue, markResult } from '#/lib/db/outbox'
import { DB_NAME } from '#/lib/db/schema'

import { makeTransactionInput } from '../db/fixtures'

afterEach(async () => {
  await closeDb()
  await deleteDB(DB_NAME)
})

describe('listLocallyReferencedAccountIds', () => {
  it('memuat akun asal dan tujuan dari operasi terbuka', async () => {
    await enqueue({
      entity: 'transaction',
      id: 't-1',
      baseVersion: null,
      data: makeTransactionInput({
        type: 'transfer',
        accountId: 'dompet',
        toAccountId: 'bca',
        categoryId: null,
      }),
    })

    expect(await listLocallyReferencedAccountIds()).toEqual(
      new Set(['dompet', 'bca']),
    )
  })

  it('operasi ditolak yang belum ditutup tetap menahan; yang sudah dibalas sukses tidak', async () => {
    const rejected = await enqueue({
      entity: 'transaction',
      id: 't-1',
      baseVersion: null,
      data: makeTransactionInput({ accountId: 'lama' }),
    })
    const created = await enqueue({
      entity: 'transaction',
      id: 't-2',
      baseVersion: null,
      data: makeTransactionInput({ accountId: 'terkirim' }),
    })

    await markResult([
      { clientId: rejected.clientId, status: 'rejected', error: 'x' },
      { clientId: created.clientId, status: 'created' },
    ])

    expect(await listLocallyReferencedAccountIds()).toEqual(new Set(['lama']))
  })

  it('operasi hapus tanpa data tidak merujuk akun', async () => {
    await enqueue({
      entity: 'transaction',
      id: 't-1',
      baseVersion: 1,
      deleted: true,
    })

    expect((await listLocallyReferencedAccountIds()).size).toBe(0)
  })
})
