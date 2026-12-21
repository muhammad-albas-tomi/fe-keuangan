import '../db/structured-clone'
import 'fake-indexeddb/auto'
import { deleteDB } from 'idb'

import { closeDb, getDb } from '#/lib/db/database'
import { enqueue, markResult } from '#/lib/db/outbox'
import { DB_NAME } from '#/lib/db/schema'
import { put } from '#/lib/db/stores'
import { listTransactionsView, overlayRow } from '#/lib/transactions/view'

import {
  makeOperation,
  makeTransaction,
  makeTransactionInput,
} from './fixtures'

describe('lib/transactions/view', () => {
  describe('overlayRow', () => {
    const mirror = makeTransaction({ id: 'tx-1', version: 3, amount: 1_000 })

    it('tanpa operasi: synced, apa adanya dari cermin', () => {
      expect(overlayRow(mirror, [], [])).toEqual({
        ...mirror,
        syncState: 'synced',
        onServer: true,
        operation: null,
      })
    })

    it('tanpa cermin dan tanpa operasi: tidak ada baris', () => {
      expect(overlayRow(undefined, [], [])).toBeNull()
    })

    it('create pending tanpa cermin: baris lokal version 0, pending, belum di server', () => {
      const create = makeOperation({
        id: 'tx-1',
        clientId: 'op-1',
        data: makeTransactionInput({ amount: 5_000 }),
      })

      expect(overlayRow(undefined, [create], [])).toMatchObject({
        id: 'tx-1',
        clientId: 'op-1',
        version: 0,
        amount: 5_000,
        syncState: 'pending',
        onServer: false,
        operation: create,
      })
    })

    it('update pending menimpa data tetapi mempertahankan versi server', () => {
      const update = makeOperation({
        id: 'tx-1',
        clientId: 'op-2',
        baseVersion: 3,
        data: makeTransactionInput({ amount: 2_000 }),
      })

      expect(overlayRow(mirror, [update], [])).toMatchObject({
        version: 3,
        amount: 2_000,
        syncState: 'pending',
        onServer: true,
      })
    })

    it('operasi terbuka diterapkan berurutan; yang terakhir menang', () => {
      const sending = makeOperation({
        id: 'tx-1',
        clientId: 'op-1',
        status: 'sending',
        data: makeTransactionInput({ amount: 1, note: 'a' }),
      })
      const pending = makeOperation({
        id: 'tx-1',
        clientId: 'op-2',
        baseVersion: 1,
        data: makeTransactionInput({ amount: 2, note: 'b' }),
      })

      expect(overlayRow(undefined, [sending, pending], [])).toMatchObject({
        amount: 2,
        note: 'b',
        operation: pending,
      })
    })

    it('delete terbuka menyembunyikan baris', () => {
      const del = makeOperation({
        id: 'tx-1',
        clientId: 'op-3',
        baseVersion: 3,
        deleted: true,
        data: undefined,
      })

      expect(overlayRow(mirror, [del], [])).toBeNull()
    })

    it('conflict: data server tampil, perubahan lokal ada di operation', () => {
      const conflict = makeOperation({
        id: 'tx-1',
        clientId: 'op-4',
        status: 'conflict',
        data: makeTransactionInput({ amount: 2_000 }),
      })

      expect(overlayRow(mirror, [], [conflict])).toMatchObject({
        amount: 1_000,
        syncState: 'conflict',
        operation: conflict,
      })
    })

    it('rejected pada update: data server tampil, onServer true', () => {
      const rejected = makeOperation({
        id: 'tx-1',
        clientId: 'op-5',
        status: 'rejected',
        lastError: 'categoryNotFound',
      })

      expect(overlayRow(mirror, [], [rejected])).toMatchObject({
        amount: 1_000,
        syncState: 'rejected',
        onServer: true,
      })
    })

    it('rejected pada create: data lokal tampil, onServer false', () => {
      const rejected = makeOperation({
        id: 'tx-1',
        clientId: 'op-5',
        status: 'rejected',
        data: makeTransactionInput({ amount: 7_000 }),
      })

      expect(overlayRow(undefined, [], [rejected])).toMatchObject({
        amount: 7_000,
        version: 0,
        syncState: 'rejected',
        onServer: false,
      })
    })

    it('rejected pada delete tanpa cermin: tidak ada baris', () => {
      const rejected = makeOperation({
        id: 'tx-1',
        clientId: 'op-6',
        status: 'rejected',
        deleted: true,
        data: undefined,
      })

      expect(overlayRow(undefined, [], [rejected])).toBeNull()
    })

    it('operasi terbuka mengalahkan catatan conflict lama', () => {
      const conflict = makeOperation({
        id: 'tx-1',
        clientId: 'op-4',
        status: 'conflict',
      })
      const pending = makeOperation({
        id: 'tx-1',
        clientId: 'op-7',
        baseVersion: 3,
      })

      expect(overlayRow(mirror, [pending], [conflict])).toMatchObject({
        syncState: 'pending',
        operation: pending,
      })
    })

    it('catatan terakhir dipakai bila ada beberapa', () => {
      const first = makeOperation({
        id: 'tx-1',
        clientId: 'a',
        status: 'conflict',
      })
      const second = makeOperation({
        id: 'tx-1',
        clientId: 'b',
        status: 'rejected',
      })

      expect(overlayRow(mirror, [], [first, second])).toMatchObject({
        syncState: 'rejected',
        operation: second,
      })
    })

    it('tombstone disembunyikan; operasi terbuka padanya diabaikan', () => {
      const tombstone = makeTransaction({
        id: 'tx-1',
        deletedAt: '2026-12-21T04:00:00.000Z',
      })
      const update = makeOperation({
        id: 'tx-1',
        clientId: 'op-8',
        baseVersion: 3,
      })

      expect(overlayRow(tombstone, [update], [])).toBeNull()
    })

    it('tombstone dengan conflict tampil agar pengguna tahu editnya kalah', () => {
      const tombstone = makeTransaction({
        id: 'tx-1',
        deletedAt: '2026-12-21T04:00:00.000Z',
      })
      const conflict = makeOperation({
        id: 'tx-1',
        clientId: 'op-9',
        status: 'conflict',
      })

      expect(overlayRow(tombstone, [], [conflict])).toMatchObject({
        deletedAt: '2026-12-21T04:00:00.000Z',
        syncState: 'conflict',
      })
    })
  })

  describe('listTransactionsView', () => {
    afterEach(async () => {
      await closeDb()
      await deleteDB(DB_NAME)
    })

    async function seed() {
      await put(
        'transactions',
        makeTransaction({
          id: 'a',
          occurredOn: '2026-12-20',
          occurredAt: '2026-12-20T22:00:00+07:00',
        }),
      )
      await put(
        'transactions',
        makeTransaction({
          id: 'b',
          occurredOn: '2026-12-21',
          occurredAt: '2026-12-21T08:00:00+07:00',
          accountId: 'acc-2',
          categoryId: 'cat-2',
        }),
      )
      await put(
        'transactions',
        makeTransaction({
          id: 'c',
          type: 'transfer',
          categoryId: null,
          accountId: 'acc-1',
          toAccountId: 'acc-2',
          occurredOn: '2026-12-21',
          // 08:30 +07:00 = 01:30Z; lebih awal dari b secara string tetapi lebih akhir secara waktu.
          occurredAt: '2026-12-21T08:30:00+07:00',
        }),
      )
    }

    it('urut occurredOn DESC lalu occurredAt DESC menurut instan, bukan string', async () => {
      await seed()
      await put(
        'transactions',
        makeTransaction({
          id: 'd',
          occurredOn: '2026-12-21',
          // 08:15Z = 15:15 +07:00: instan paling akhir walau string-nya lebih kecil
          occurredAt: '2026-12-21T08:15:00Z',
        }),
      )

      const ids = (await listTransactionsView()).map((row) => row.id)

      expect(ids).toEqual(['d', 'c', 'b', 'a'])
    })

    it('filter akun mencakup akun tujuan transfer; filter kategori dan rentang tanggal', async () => {
      await seed()

      expect(
        (await listTransactionsView({ accountId: 'acc-2' })).map((r) => r.id),
      ).toEqual(['c', 'b'])
      expect(
        (await listTransactionsView({ categoryId: 'cat-2' })).map((r) => r.id),
      ).toEqual(['b'])
      expect(
        (
          await listTransactionsView({ from: '2026-12-21', to: '2026-12-21' })
        ).map((r) => r.id),
      ).toEqual(['c', 'b'])
      expect(
        (await listTransactionsView({ to: '2026-12-20' })).map((r) => r.id),
      ).toEqual(['a'])
    })

    it('menyertakan create pending, menyembunyikan yang dihapus, dan filter berlaku pada hasil overlay', async () => {
      await seed()
      await enqueue({
        entity: 'transaction',
        id: 'new',
        baseVersion: null,
        data: makeTransactionInput({
          accountId: 'acc-9',
          occurredOn: '2026-12-22',
        }),
      })
      await enqueue({
        entity: 'transaction',
        id: 'a',
        baseVersion: 1,
        deleted: true,
      })
      // edit pending memindahkan b ke akun lain: filter memakai data overlay
      await enqueue({
        entity: 'transaction',
        id: 'b',
        baseVersion: 1,
        data: makeTransactionInput({
          accountId: 'acc-9',
          occurredOn: '2026-12-21',
        }),
      })

      const all = await listTransactionsView()

      expect(all.map((r) => [r.id, r.syncState])).toEqual([
        ['new', 'pending'],
        ['b', 'pending'],
        ['c', 'synced'],
      ])
      expect(
        (await listTransactionsView({ accountId: 'acc-9' })).map((r) => r.id),
      ).toEqual(['new', 'b'])
    })

    it('operasi yang sudah di-ack tidak lagi menjadi overlay', async () => {
      await seed()

      const operation = await enqueue({
        entity: 'transaction',
        id: 'a',
        baseVersion: 1,
        data: makeTransactionInput({ amount: 99 }),
      })

      await markResult([{ clientId: operation.clientId, status: 'updated' }])

      const db = await getDb()

      expect(await db.getAll('outbox')).toHaveLength(1)
      expect(
        (await listTransactionsView()).find((r) => r.id === 'a'),
      ).toMatchObject({
        amount: 10_000,
        syncState: 'synced',
      })
    })
  })
})
