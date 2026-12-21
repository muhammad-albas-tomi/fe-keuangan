import '../db/structured-clone'
import 'fake-indexeddb/auto'
import { deleteDB } from 'idb'

import { closeDb, getDb } from '#/lib/db/database'
import * as outbox from '#/lib/db/outbox'
import type * as OutboxModule from '#/lib/db/outbox'
import { DB_NAME } from '#/lib/db/schema'
import { put } from '#/lib/db/stores'
import { editTransaction } from '#/lib/transactions/repository'

import { makeDraft, makeTransaction } from './fixtures'

jest.mock('#/lib/db/outbox', () => {
  const actual = jest.requireActual<typeof OutboxModule>('#/lib/db/outbox')

  return { ...actual, replacePendingData: jest.fn(actual.replacePendingData) }
})

afterEach(async () => {
  await closeDb()
  await deleteDB(DB_NAME)
})

describe('lib/transactions/repository (balapan dengan runner)', () => {
  it('operasi pending diklaim runner tepat sebelum diganti: edit menjadi update baru setelah sending', async () => {
    await put('transactions', makeTransaction({ id: 'tx-1', version: 4 }))
    await editTransaction('tx-1', makeDraft({ amount: 2_000 }))

    // Runner mengklaim operasi di antara pembacaan dan penggantian data.
    const actual = jest.requireActual<typeof OutboxModule>('#/lib/db/outbox')

    jest
      .mocked(outbox.replacePendingData)
      .mockImplementationOnce(async (clientId) => {
        await actual.markSending([clientId])

        return null
      })

    await editTransaction('tx-1', makeDraft({ amount: 3_000 }))

    const db = await getDb()
    const operations = (await db.getAll('outbox')).sort((a, b) =>
      a.createdAt < b.createdAt ? -1 : 1,
    )

    expect(operations).toHaveLength(2)
    expect(operations[0]).toMatchObject({
      status: 'sending',
      baseVersion: 4,
      data: { amount: 2_000 },
    })
    expect(operations[1]).toMatchObject({
      status: 'pending',
      baseVersion: 5,
      data: { amount: 3_000 },
    })
  })
})
