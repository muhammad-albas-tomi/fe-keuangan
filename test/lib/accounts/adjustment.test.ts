import '../db/structured-clone'
import 'fake-indexeddb/auto'
import { deleteDB } from 'idb'

import {
  ADJUSTMENT_NOTE,
  adjustmentDraft,
  planAdjustment,
  recordAdjustment,
} from '#/lib/accounts/adjustment'
import { closeDb } from '#/lib/db/database'
import { listOpen } from '#/lib/db/outbox'
import { DB_NAME } from '#/lib/db/schema'
import { accountBalances } from '#/lib/transactions/selectors'
import { listTransactionsView } from '#/lib/transactions/view'

import { makeAccount } from '../transactions/fixtures'

afterEach(async () => {
  await closeDb()
  await deleteDB(DB_NAME)
})

describe('planAdjustment', () => {
  it('saldo nyata lebih besar = pemasukan, lebih kecil = pengeluaran, selisih mutlak', () => {
    expect(planAdjustment(100_000, 125_000)).toEqual({
      type: 'income',
      amount: 25_000,
    })
    expect(planAdjustment(100_000, 40_000)).toEqual({
      type: 'expense',
      amount: 60_000,
    })
  })

  it('saldo negatif tercatat pun dikoreksi benar; sama = tidak ada penyesuaian', () => {
    expect(planAdjustment(-20_000, 0)).toEqual({
      type: 'income',
      amount: 20_000,
    })
    expect(planAdjustment(75_000, 75_000)).toBeNull()
  })
})

describe('recordAdjustment', () => {
  it('menulis transaksi adjustment ke outbox tanpa kategori dan tujuan', async () => {
    const plan = await recordAdjustment({
      accountId: 'dompet',
      recordedBalance: 100_000,
      actualBalance: 70_000,
      occurredOn: '2026-12-21',
    })

    expect(plan).toEqual({ type: 'expense', amount: 30_000 })

    const [operation] = await listOpen()

    expect(operation.data).toMatchObject({
      type: 'expense',
      source: 'adjustment',
      accountId: 'dompet',
      toAccountId: null,
      categoryId: null,
      amount: 30_000,
      occurredOn: '2026-12-21',
      note: ADJUSTMENT_NOTE,
    })
    expect(operation.baseVersion).toBeNull()
  })

  it('setelah koreksi saldo lokal sama dengan saldo nyata', async () => {
    const dompet = makeAccount({ id: 'dompet', openingBalance: 100_000 })

    await recordAdjustment({
      accountId: 'dompet',
      recordedBalance: 100_000,
      actualBalance: 130_000,
      occurredOn: '2026-12-21',
    })

    const balances = accountBalances([dompet], await listTransactionsView())

    expect(balances.get('dompet')).toBe(130_000)
  })

  it('saldo sudah sama: tidak menulis apa pun', async () => {
    expect(
      await recordAdjustment({
        accountId: 'dompet',
        recordedBalance: 5_000,
        actualBalance: 5_000,
        occurredOn: '2026-12-21',
      }),
    ).toBeNull()
    expect(await listOpen()).toEqual([])
  })
})

describe('adjustmentDraft', () => {
  it('selalu source adjustment dengan jenis dari rencana', () => {
    expect(
      adjustmentDraft(
        { type: 'income', amount: 1 },
        { accountId: 'a', occurredOn: '2026-12-21' },
      ),
    ).toMatchObject({ type: 'income', source: 'adjustment', amount: 1 })
  })
})
