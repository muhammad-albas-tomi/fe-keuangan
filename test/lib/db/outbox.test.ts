import './structured-clone'
import 'fake-indexeddb/auto'
import { deleteDB } from 'idb'

import { closeDb, getDb } from '#/lib/db/database'
import {
  countPending,
  dismiss,
  enqueue,
  findOpenByEntityId,
  listNeedsAttention,
  listOpen,
  listPending,
  markFailed,
  markResult,
  markSending,
  pruneAcknowledged,
  removePending,
  replacePendingData,
  requeueSending,
} from '#/lib/db/outbox'
import { DB_NAME } from '#/lib/db/schema'

import { makeTransactionInput } from './fixtures'

function enqueueCreate(id: string) {
  return enqueue({
    entity: 'transaction',
    id,
    baseVersion: null,
    data: makeTransactionInput(),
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
      data: makeTransactionInput(),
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

  describe('operasi lanjutan Sprint 2', () => {
    function enqueueUpdate(id: string, baseVersion: number) {
      return enqueue({
        entity: 'transaction',
        id,
        baseVersion,
        data: makeTransactionInput({ amount: 20_000 }),
      })
    }

    it('findOpenByEntityId mengembalikan operasi terbuka terbaru untuk id itu', async () => {
      const create = await enqueueCreate('tx-1')
      await enqueueCreate('tx-2')

      expect((await findOpenByEntityId('tx-1'))?.clientId).toBe(create.clientId)

      await markSending([create.clientId])
      const update = await enqueueUpdate('tx-1', 1)

      // Ada sending dan pending: yang terbaru (pending) yang dikembalikan.
      expect((await findOpenByEntityId('tx-1'))?.clientId).toBe(update.clientId)
      expect(await findOpenByEntityId('tidak-ada')).toBeUndefined()
      expect((await listOpen()).map((op) => op.id)).toEqual([
        'tx-1',
        'tx-2',
        'tx-1',
      ])
    })

    it('findOpenByEntityId mengabaikan operasi yang sudah dibalas', async () => {
      const create = await enqueueCreate('tx-1')
      const conflict = await enqueueUpdate('tx-1', 1)

      await markSending([create.clientId, conflict.clientId])
      await markResult([
        { clientId: create.clientId, status: 'created' },
        { clientId: conflict.clientId, status: 'conflict' },
      ])

      expect(await findOpenByEntityId('tx-1')).toBeUndefined()
      expect(await listOpen()).toEqual([])
    })

    it('replacePendingData mengganti data operasi pending tanpa mengubah tipenya', async () => {
      const create = await enqueueCreate('tx-1')
      const data = makeTransactionInput({ amount: 55_000, note: 'baru' })

      const replaced = await replacePendingData(create.clientId, data)

      expect(replaced).toEqual({ ...create, data })
      expect(replaced).toMatchObject({ baseVersion: null, status: 'pending' })
      expect(await getOperation(create.clientId)).toEqual(replaced)
    })

    it('replacePendingData menolak operasi yang sudah sending, hapus, atau tidak ada', async () => {
      const sending = await enqueueCreate('tx-1')
      const del = await enqueue({
        entity: 'transaction',
        id: 'tx-2',
        baseVersion: 1,
        deleted: true,
      })
      const data = makeTransactionInput({ amount: 1 })

      await markSending([sending.clientId])

      expect(await replacePendingData(sending.clientId, data)).toBeNull()
      expect(await replacePendingData(del.clientId, data)).toBeNull()
      expect(await replacePendingData('tidak-ada', data)).toBeNull()
      expect(await getOperation(sending.clientId)).toMatchObject({
        status: 'sending',
        data: makeTransactionInput(),
      })
      expect(await getOperation(del.clientId)).not.toHaveProperty('data')
    })

    it('removePending hanya membuang operasi pending', async () => {
      const pending = await enqueueCreate('tx-1')
      const sending = await enqueueCreate('tx-2')

      await markSending([sending.clientId])

      expect(await removePending(sending.clientId)).toBe(false)
      expect(await removePending('tidak-ada')).toBe(false)
      expect(await removePending(pending.clientId)).toBe(true)
      expect(await getOperation(pending.clientId)).toBeUndefined()
      expect(await getOperation(sending.clientId)).toBeDefined()
    })

    it('pruneAcknowledged membuang yang dikonfirmasi dan menyimpan sisanya', async () => {
      const ops = [
        await enqueueCreate('tx-1'),
        await enqueueCreate('tx-2'),
        await enqueueCreate('tx-3'),
        await enqueueCreate('tx-4'),
        await enqueueCreate('tx-5'),
        await enqueueCreate('tx-6'),
        await enqueueCreate('tx-7'),
      ]

      await markSending(ops.slice(0, 6).map((op) => op.clientId))
      await markResult([
        { clientId: ops[0].clientId, status: 'created' },
        { clientId: ops[1].clientId, status: 'updated' },
        { clientId: ops[2].clientId, status: 'deleted' },
        { clientId: ops[3].clientId, status: 'duplicate' },
        { clientId: ops[4].clientId, status: 'conflict' },
        { clientId: ops[5].clientId, status: 'rejected', error: 'x' },
      ])

      expect(await pruneAcknowledged()).toBe(4)
      expect(await pruneAcknowledged()).toBe(0)

      const db = await getDb()

      expect((await db.getAll('outbox')).map((op) => op.id).sort()).toEqual([
        'tx-5',
        'tx-6',
        'tx-7',
      ])
    })

    it('listNeedsAttention memuat conflict dan rejected berurutan, dismiss menutupnya', async () => {
      const first = await enqueueCreate('tx-1')
      const second = await enqueueCreate('tx-2')
      const third = await enqueueCreate('tx-3')
      const open = await enqueueCreate('tx-4')

      await markSending([first.clientId, second.clientId, third.clientId])
      await markResult([
        { clientId: first.clientId, status: 'rejected', error: 'amount' },
        { clientId: second.clientId, status: 'created' },
        { clientId: third.clientId, status: 'conflict' },
      ])

      expect((await listNeedsAttention()).map((op) => op.id)).toEqual([
        'tx-1',
        'tx-3',
      ])

      // Hanya conflict/rejected yang bisa ditutup.
      expect(await dismiss(second.clientId)).toBe(false)
      expect(await dismiss(open.clientId)).toBe(false)
      expect(await dismiss('tidak-ada')).toBe(false)
      expect(await dismiss(first.clientId)).toBe(true)

      expect((await listNeedsAttention()).map((op) => op.id)).toEqual(['tx-3'])
      expect(await getOperation(open.clientId)).toBeDefined()
    })
  })
})
