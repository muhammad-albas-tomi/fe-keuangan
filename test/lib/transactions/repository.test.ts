import '../db/structured-clone'
import 'fake-indexeddb/auto'
import { deleteDB } from 'idb'

import { subscribeDataChanged } from '#/lib/db/changes'
import type { DataChangedStore } from '#/lib/db/changes'
import { closeDb, getDb } from '#/lib/db/database'
import {
  listNeedsAttention,
  listOpen,
  markResult,
  markSending,
} from '#/lib/db/outbox'
import { DB_NAME } from '#/lib/db/schema'
import { put } from '#/lib/db/stores'
import {
  deleteTransaction,
  discardOperation,
  editTransaction,
  recordTransaction,
} from '#/lib/transactions/repository'
import { setSyncTrigger } from '#/lib/transactions/sync-trigger'
import { getTransactionRow } from '#/lib/transactions/view'

import { makeDraft, makeTransaction } from './fixtures'

const trigger = jest.fn()

async function allOperations() {
  const db = await getDb()

  return (await db.getAll('outbox')).sort((a, b) =>
    a.createdAt < b.createdAt ? -1 : 1,
  )
}

// Mensimulasikan server membalas operasi: cermin ditulis dulu, lalu di-ack.
async function ack(
  clientId: string,
  status: 'created' | 'updated' | 'deleted' | 'conflict' | 'rejected',
  mirror?: ReturnType<typeof makeTransaction>,
) {
  if (mirror) await put('transactions', mirror)

  await markResult([{ clientId, status }])
}

// Mencatat setiap notifikasi perubahan data lewat jalur nyata.
const notified: DataChangedStore[] = []
let unsubscribe: () => void

beforeEach(() => {
  setSyncTrigger(trigger)
  notified.length = 0
  unsubscribe = subscribeDataChanged((store) => notified.push(store))
})

afterEach(async () => {
  unsubscribe()
  setSyncTrigger(null)
  jest.restoreAllMocks()
  trigger.mockClear()
  await closeDb()
  await deleteDB(DB_NAME)
})

describe('lib/transactions/repository', () => {
  describe('recordTransaction', () => {
    it('antre create baseVersion null dengan id UUID dan occurredAt ber-offset', async () => {
      const id = await recordTransaction(
        makeDraft({ note: '  kopi  ' }),
        new Date('2026-12-21T03:00:00.000Z'),
      )
      const [operation] = await allOperations()

      expect(id).toMatch(/^[0-9a-f-]{36}$/)
      expect(operation).toMatchObject({
        id,
        baseVersion: null,
        status: 'pending',
        data: { note: 'kopi' },
      })
      expect(Date.parse(operation.data!.occurredAt)).toBe(
        Date.parse('2026-12-21T03:00:00.000Z'),
      )
      expect(operation.data!.occurredAt).toMatch(/[+-]\d{2}:\d{2}$/)
    })

    it('catatan kosong atau spasi disimpan sebagai null', async () => {
      await recordTransaction(makeDraft({ note: '   ' }))

      expect((await allOperations())[0]?.data?.note).toBeNull()
    })

    it('memberi tahu pembaca lalu memicu sinkron, berurutan', async () => {
      const calls: string[] = []

      const stop = subscribeDataChanged((store) =>
        calls.push(`notify:${store}`),
      )

      trigger.mockImplementation(() => calls.push('sync'))

      await recordTransaction(makeDraft())
      stop()

      expect(calls).toEqual(['notify:outbox', 'sync'])
    })

    it('tanpa pemicu terdaftar tetap berhasil (mode offline tanpa sesi)', async () => {
      setSyncTrigger(null)

      await expect(recordTransaction(makeDraft())).resolves.toEqual(
        expect.any(String),
      )
    })

    it('baris langsung tampil sebagai pending di tampilan', async () => {
      const id = await recordTransaction(makeDraft({ amount: 25_000 }))

      expect(await getTransactionRow(id)).toMatchObject({
        id,
        amount: 25_000,
        syncState: 'pending',
        onServer: false,
      })
    })
  })

  describe('editTransaction (tabel penggabungan §3.4)', () => {
    it('create pending: data diganti, tetap satu operasi create', async () => {
      const id = await recordTransaction(makeDraft({ amount: 1_000 }))

      await editTransaction(id, makeDraft({ amount: 2_000 }))

      const operations = await allOperations()

      expect(operations).toHaveLength(1)
      expect(operations[0]).toMatchObject({
        baseVersion: null,
        status: 'pending',
        data: { amount: 2_000 },
      })
    })

    it('update pending: data diganti, baseVersion tetap', async () => {
      await put('transactions', makeTransaction({ id: 'tx-1', version: 4 }))
      await editTransaction('tx-1', makeDraft({ amount: 2_000 }))
      await editTransaction('tx-1', makeDraft({ amount: 3_000 }))

      const operations = await allOperations()

      expect(operations).toHaveLength(1)
      expect(operations[0]).toMatchObject({
        baseVersion: 4,
        data: { amount: 3_000 },
      })
    })

    it('operasi sending (create): update baru dengan baseVersion 1', async () => {
      const id = await recordTransaction(makeDraft({ amount: 1_000 }))
      const [create] = await allOperations()

      await markSending([create.clientId])
      await editTransaction(id, makeDraft({ amount: 2_000 }))

      const operations = await allOperations()

      expect(operations).toHaveLength(2)
      expect(operations[0]).toMatchObject({
        status: 'sending',
        baseVersion: null,
      })
      expect(operations[1]).toMatchObject({
        status: 'pending',
        baseVersion: 1,
        data: { amount: 2_000 },
      })
      expect(await getTransactionRow(id)).toMatchObject({
        amount: 2_000,
        syncState: 'pending',
      })
    })

    it('operasi sending (update): update baru dengan baseVersion + 1', async () => {
      await put('transactions', makeTransaction({ id: 'tx-1', version: 4 }))
      await editTransaction('tx-1', makeDraft({ amount: 2_000 }))

      const [update] = await allOperations()

      await markSending([update.clientId])
      await editTransaction('tx-1', makeDraft({ amount: 3_000 }))

      expect((await allOperations())[1]).toMatchObject({
        baseVersion: 5,
        data: { amount: 3_000 },
      })
    })

    it('edit ketiga setelah sending menimpa update pending, bukan menambah', async () => {
      await put('transactions', makeTransaction({ id: 'tx-1', version: 4 }))
      await editTransaction('tx-1', makeDraft({ amount: 2_000 }))
      await markSending([(await allOperations())[0].clientId])
      await editTransaction('tx-1', makeDraft({ amount: 3_000 }))
      await editTransaction('tx-1', makeDraft({ amount: 4_000 }))

      const operations = await allOperations()

      expect(operations).toHaveLength(2)
      expect(operations[1]).toMatchObject({
        baseVersion: 5,
        data: { amount: 4_000 },
      })
    })

    it('tanpa operasi (tersinkron): update dengan baseVersion = versi cermin', async () => {
      await put('transactions', makeTransaction({ id: 'tx-1', version: 7 }))
      await editTransaction('tx-1', makeDraft({ amount: 2_000 }))

      expect(await allOperations()).toEqual([
        expect.objectContaining({
          id: 'tx-1',
          baseVersion: 7,
          status: 'pending',
          data: expect.objectContaining({ amount: 2_000 }),
        }),
      ])
    })

    it('tanpa occurredAt: urutan dalam hari dipertahankan; dengan occurredAt: diganti', async () => {
      await put(
        'transactions',
        makeTransaction({
          id: 'tx-1',
          occurredAt: '2026-12-20T08:00:00+07:00',
        }),
      )
      await editTransaction('tx-1', makeDraft())

      expect((await allOperations())[0]?.data?.occurredAt).toBe(
        '2026-12-20T08:00:00+07:00',
      )

      await editTransaction('tx-1', {
        ...makeDraft(),
        occurredAt: '2026-12-21T09:00:00+07:00',
      })

      expect((await allOperations())[0]?.data?.occurredAt).toBe(
        '2026-12-21T09:00:00+07:00',
      )
    })

    it('melempar untuk id tak dikenal, tombstone, dan transaksi yang sedang dihapus', async () => {
      await put(
        'transactions',
        makeTransaction({ id: 'gone', deletedAt: '2026-12-21T04:00:00.000Z' }),
      )
      await put('transactions', makeTransaction({ id: 'tx-1' }))
      await deleteTransaction('tx-1')

      await expect(editTransaction('nope', makeDraft())).rejects.toThrow()
      await expect(editTransaction('gone', makeDraft())).rejects.toThrow()
      await expect(editTransaction('tx-1', makeDraft())).rejects.toThrow()
    })

    it('memanggil notify lalu sinkron di setiap jalur', async () => {
      await put('transactions', makeTransaction({ id: 'tx-1' }))
      await editTransaction('tx-1', makeDraft({ amount: 2_000 }))
      await editTransaction('tx-1', makeDraft({ amount: 3_000 }))

      expect(notified).toEqual(['outbox', 'outbox'])
      expect(trigger).toHaveBeenCalledTimes(2)
    })

    it('mengedit baris conflict: menutup catatan konflik dan update memakai versi server', async () => {
      await put('transactions', makeTransaction({ id: 'tx-1', version: 2 }))
      await editTransaction('tx-1', makeDraft({ amount: 2_000 }))

      const [update] = await allOperations()

      await ack(
        update.clientId,
        'conflict',
        makeTransaction({ id: 'tx-1', version: 3, amount: 9_000 }),
      )
      expect(await listNeedsAttention()).toHaveLength(1)

      await editTransaction('tx-1', makeDraft({ amount: 5_000 }))

      expect(await listNeedsAttention()).toHaveLength(0)
      expect(await listOpen()).toEqual([
        expect.objectContaining({
          baseVersion: 3,
          data: expect.objectContaining({ amount: 5_000 }),
        }),
      ])
    })

    it('source baris dikirim apa adanya (recurring, adjustment), bukan dari isian form', async () => {
      await put(
        'transactions',
        makeTransaction({ id: 'rec-1', source: 'recurring', version: 3 }),
      )
      await put(
        'transactions',
        makeTransaction({
          id: 'adj-1',
          source: 'adjustment',
          categoryId: null,
          version: 2,
        }),
      )

      // Form catat selalu membentuk `source: 'manual'`.
      await editTransaction('rec-1', makeDraft({ amount: 2_000 }))
      await editTransaction(
        'adj-1',
        makeDraft({ amount: 5_000, categoryId: null }),
      )

      expect(await listOpen()).toEqual([
        expect.objectContaining({
          id: 'rec-1',
          baseVersion: 3,
          data: expect.objectContaining({ source: 'recurring', amount: 2_000 }),
        }),
        expect.objectContaining({
          id: 'adj-1',
          baseVersion: 2,
          data: expect.objectContaining({
            source: 'adjustment',
            amount: 5_000,
          }),
        }),
      ])

      // Edit kedua menimpa update pending; source tetap dari baris.
      await editTransaction('rec-1', makeDraft({ amount: 3_000 }))

      expect((await listOpen())[0]?.data).toMatchObject({
        source: 'recurring',
        amount: 3_000,
      })
    })

    it('mengedit create yang ditolak: dibuat ulang dengan id sama dan baseVersion null', async () => {
      const id = await recordTransaction(makeDraft({ amount: 1_000 }))
      const [create] = await allOperations()

      await ack(create.clientId, 'rejected')
      expect(await getTransactionRow(id)).toMatchObject({
        syncState: 'rejected',
        onServer: false,
      })

      await editTransaction(id, makeDraft({ amount: 2_000 }))

      expect(await listNeedsAttention()).toHaveLength(0)
      expect(await listOpen()).toEqual([
        expect.objectContaining({
          id,
          baseVersion: null,
          data: expect.objectContaining({ amount: 2_000 }),
        }),
      ])
    })
  })

  describe('deleteTransaction (tabel penggabungan §3.4)', () => {
    it('create pending: operasi dibuang, baris lenyap, tidak ada yang dikirim', async () => {
      const id = await recordTransaction(makeDraft())

      await deleteTransaction(id)

      expect(await allOperations()).toEqual([])
      expect(await getTransactionRow(id)).toBeNull()
    })

    it('create pending setelah diedit: tetap lenyap seluruhnya', async () => {
      const id = await recordTransaction(makeDraft())

      await editTransaction(id, makeDraft({ amount: 2 }))
      await deleteTransaction(id)

      expect(await allOperations()).toEqual([])
    })

    it('update pending: diganti delete dengan baseVersion update itu', async () => {
      await put('transactions', makeTransaction({ id: 'tx-1', version: 4 }))
      await editTransaction('tx-1', makeDraft({ amount: 2_000 }))
      await deleteTransaction('tx-1')

      expect(await allOperations()).toEqual([
        expect.objectContaining({
          id: 'tx-1',
          deleted: true,
          baseVersion: 4,
          status: 'pending',
        }),
      ])
      expect(await getTransactionRow('tx-1')).toBeNull()
    })

    it('operasi sending (create): delete baru dengan baseVersion 1, create tetap terkirim', async () => {
      const id = await recordTransaction(makeDraft())

      await markSending([(await allOperations())[0].clientId])
      await deleteTransaction(id)

      const operations = await allOperations()

      expect(operations.map((op) => [op.status, op.deleted ?? false])).toEqual([
        ['sending', false],
        ['pending', true],
      ])
      expect(operations[1]?.baseVersion).toBe(1)
    })

    it('operasi sending (update): delete dengan baseVersion + 1', async () => {
      await put('transactions', makeTransaction({ id: 'tx-1', version: 4 }))
      await editTransaction('tx-1', makeDraft({ amount: 2_000 }))
      await markSending([(await allOperations())[0].clientId])
      await deleteTransaction('tx-1')

      expect((await allOperations())[1]).toMatchObject({
        deleted: true,
        baseVersion: 5,
      })
    })

    it('tanpa operasi (tersinkron): delete dengan versi cermin', async () => {
      await put('transactions', makeTransaction({ id: 'tx-1', version: 3 }))
      await deleteTransaction('tx-1')

      expect(await allOperations()).toEqual([
        expect.objectContaining({ id: 'tx-1', deleted: true, baseVersion: 3 }),
      ])
    })

    it('idempoten: hapus kedua, id tak dikenal, dan tombstone tidak mengantre apa pun', async () => {
      await put('transactions', makeTransaction({ id: 'tx-1' }))
      await put(
        'transactions',
        makeTransaction({ id: 'gone', deletedAt: '2026-12-21T04:00:00.000Z' }),
      )
      await deleteTransaction('tx-1')
      await deleteTransaction('tx-1')
      await deleteTransaction('unknown')
      await deleteTransaction('gone')

      expect(await allOperations()).toHaveLength(1)
    })

    it('create yang ditolak: hapus hanya menutup catatan, tanpa delete ke server', async () => {
      const id = await recordTransaction(makeDraft())

      await ack((await allOperations())[0].clientId, 'rejected')
      await deleteTransaction(id)

      expect(await listNeedsAttention()).toEqual([])
      expect(await getTransactionRow(id)).toBeNull()
      expect(await listOpen()).toEqual([])
    })

    it('baris conflict: delete diantre (hapus menang) dan catatan konflik ditutup', async () => {
      await put('transactions', makeTransaction({ id: 'tx-1', version: 2 }))
      await editTransaction('tx-1', makeDraft({ amount: 2_000 }))
      await ack(
        (await allOperations())[0].clientId,
        'conflict',
        makeTransaction({ id: 'tx-1', version: 3 }),
      )
      await deleteTransaction('tx-1')

      expect(await listNeedsAttention()).toEqual([])
      expect(await listOpen()).toEqual([
        expect.objectContaining({ deleted: true, baseVersion: 3 }),
      ])
    })

    it('edit yang kalah dari hapus di server: tombstone ditutup tanpa operasi baru', async () => {
      await put('transactions', makeTransaction({ id: 'tx-1', version: 2 }))
      await editTransaction('tx-1', makeDraft({ amount: 2_000 }))
      await ack(
        (await allOperations())[0].clientId,
        'conflict',
        makeTransaction({
          id: 'tx-1',
          version: 3,
          deletedAt: '2026-12-21T04:00:00.000Z',
        }),
      )

      expect(await getTransactionRow('tx-1')).toMatchObject({
        syncState: 'conflict',
        deletedAt: '2026-12-21T04:00:00.000Z',
      })

      await deleteTransaction('tx-1')

      expect(await allOperations()).toEqual([])
      expect(await getTransactionRow('tx-1')).toBeNull()
    })

    it('memanggil notify dan sinkron', async () => {
      const id = await recordTransaction(makeDraft())

      notified.length = 0
      trigger.mockClear()
      await deleteTransaction(id)

      expect(notified).toEqual(['outbox'])
      expect(trigger).toHaveBeenCalledTimes(1)
    })
  })

  describe('discardOperation', () => {
    it('menutup operasi conflict/rejected dan memberi tahu pembaca', async () => {
      const id = await recordTransaction(makeDraft())
      const [create] = await allOperations()

      await ack(create.clientId, 'rejected')

      notified.length = 0

      expect(await discardOperation(create.clientId)).toBe(true)
      expect(notified).toEqual(['outbox'])
      expect(await getTransactionRow(id)).toBeNull()
    })

    it('operasi pending tidak bisa dibuang lewat jalur ini', async () => {
      const id = await recordTransaction(makeDraft())
      const [create] = await allOperations()
      notified.length = 0

      expect(await discardOperation(create.clientId)).toBe(false)
      expect(notified).toEqual([])
      expect(await getTransactionRow(id)).not.toBeNull()
    })
  })
})
