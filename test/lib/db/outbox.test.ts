import './structured-clone'
import 'fake-indexeddb/auto'
import { deleteDB } from 'idb'

import { closeDb, getDb } from '#/lib/db/database'
import {
  countPending,
  enqueue,
  listPending,
  markFailed,
  markResult,
  markSending,
  requeueSending,
} from '#/lib/db/outbox'
import { DB_NAME } from '#/lib/db/schema'

function enqueueCreate(id: string) {
  return enqueue({
    entity: 'transaction',
    id,
    baseVersion: null,
    data: { amount: 10_000 },
  })
}

async function getOperation(clientId: string) {
  const db = await getDb()

  return db.get('outbox', clientId)
}

afterEach(async () => {
  jest.restoreAllMocks()
  await closeDb()
  await deleteDB(DB_NAME)
})

describe('lib/db/outbox', () => {
  it('enqueue menyimpan operasi pending dengan clientId UUID', async () => {
    jest.spyOn(Date, 'now').mockReturnValue(Date.UTC(2026, 11, 21, 3))

    const created = await enqueueCreate('tx-1')
    const deleted = await enqueue({
      entity: 'transaction',
      id: 'tx-2',
      baseVersion: 3,
      deleted: true,
    })

    expect(created).toEqual({
      clientId: expect.stringMatching(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
      ),
      entity: 'transaction',
      id: 'tx-1',
      baseVersion: null,
      data: { amount: 10_000 },
      status: 'pending',
      attempts: 0,
      lastError: null,
      createdAt: '2026-12-21T03:00:00.000Z',
    })
    expect(deleted).toMatchObject({ deleted: true, baseVersion: 3 })
    expect(deleted).not.toHaveProperty('data')
    expect(deleted.clientId).not.toBe(created.clientId)
    expect(await getOperation(created.clientId)).toEqual(created)
  })

  it('listPending mempertahankan urutan antre pada milidetik sama dan jam mundur', async () => {
    const now = jest.spyOn(Date, 'now')

    now.mockReturnValue(Date.UTC(2026, 11, 21, 3))
    const first = await enqueueCreate('tx-1')
    const second = await enqueueCreate('tx-2')
    now.mockReturnValue(Date.UTC(2026, 11, 21, 2))
    const third = await enqueueCreate('tx-3')

    expect(second.createdAt).toBe('2026-12-21T03:00:00.001Z')
    expect(third.createdAt).toBe('2026-12-21T03:00:00.002Z')
    expect((await listPending()).map((op) => op.id)).toEqual([
      first.id,
      second.id,
      third.id,
    ])
    expect((await listPending(2)).map((op) => op.id)).toEqual(['tx-1', 'tx-2'])
  })

  it('markSending hanya mengklaim operasi pending dan menaikkan attempts', async () => {
    const first = await enqueueCreate('tx-1')
    const second = await enqueueCreate('tx-2')

    await markSending([first.clientId])
    const claimed = await markSending([
      first.clientId,
      second.clientId,
      'tidak-ada',
    ])

    expect(claimed).toEqual([{ ...second, status: 'sending', attempts: 1 }])
    expect(await getOperation(first.clientId)).toMatchObject({
      status: 'sending',
      attempts: 1,
    })
    expect(await listPending()).toEqual([])
  })

  it('countPending menghitung pending dan sending, bukan yang sudah dibalas', async () => {
    const first = await enqueueCreate('tx-1')
    const second = await enqueueCreate('tx-2')
    await enqueueCreate('tx-3')

    await markSending([first.clientId, second.clientId])
    await markResult([{ clientId: second.clientId, status: 'created' }])

    expect(await countPending()).toBe(2)
  })

  it('markResult menyimpan status server dan pesan error', async () => {
    const first = await enqueueCreate('tx-1')
    const second = await enqueueCreate('tx-2')

    await markSending([first.clientId, second.clientId])
    await markResult([
      { clientId: first.clientId, status: 'duplicate' },
      { clientId: second.clientId, status: 'rejected', error: 'amount' },
      { clientId: 'tidak-ada', status: 'created' },
    ])

    expect(await getOperation(first.clientId)).toMatchObject({
      status: 'duplicate',
      lastError: null,
    })
    expect(await getOperation(second.clientId)).toMatchObject({
      status: 'rejected',
      lastError: 'amount',
    })
    expect(await getOperation('tidak-ada')).toBeUndefined()
  })

  it('markFailed mengembalikan operasi sending ke pending dengan error', async () => {
    const sending = await enqueueCreate('tx-1')
    const settled = await enqueueCreate('tx-2')

    await markSending([sending.clientId, settled.clientId])
    await markResult([{ clientId: settled.clientId, status: 'conflict' }])
    await markFailed([sending.clientId, settled.clientId], 'Network Error')

    expect(await getOperation(sending.clientId)).toMatchObject({
      status: 'pending',
      attempts: 1,
      lastError: 'Network Error',
    })
    expect(await getOperation(settled.clientId)).toMatchObject({
      status: 'conflict',
      lastError: null,
    })
  })

  it('requeueSending mengembalikan semua operasi sending yatim ke pending', async () => {
    const first = await enqueueCreate('tx-1')
    const second = await enqueueCreate('tx-2')

    await markSending([first.clientId, second.clientId])
    await requeueSending()

    expect((await listPending()).map((op) => op.clientId)).toEqual([
      first.clientId,
      second.clientId,
    ])
  })
})
