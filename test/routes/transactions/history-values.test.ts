import {
  dayLabel,
  formInitialOf,
  groupByDay,
  rowSubtitle,
  rowTitle,
  takeDays,
} from '#/routes/(authenticated)/transactions/-components/history-values'
import type { DayGroup } from '#/routes/(authenticated)/transactions/-components/history-values'

import { makeRow, makeTransactionInput } from '../../lib/transactions/fixtures'

describe('history-values', () => {
  describe('dayLabel', () => {
    it('Hari ini, Kemarin, lalu nama hari singkat', () => {
      expect(dayLabel('2026-12-21', '2026-12-21')).toBe('Hari ini, 21 Des 2026')
      expect(dayLabel('2026-12-20', '2026-12-21')).toBe('Kemarin, 20 Des 2026')
      expect(dayLabel('2026-12-14', '2026-12-21')).toBe('Sen, 14 Des 2026')
    })
  })

  describe('groupByDay', () => {
    it('mengelompokkan per tanggal dengan urutan masukan dipertahankan', () => {
      const groups = groupByDay([
        makeRow({ id: 'a', occurredOn: '2026-12-21' }),
        makeRow({ id: 'b', occurredOn: '2026-12-21' }),
        makeRow({ id: 'c', occurredOn: '2026-12-20' }),
      ])

      expect(groups.map((group) => [group.date, group.rows.length])).toEqual([
        ['2026-12-21', 2],
        ['2026-12-20', 1],
      ])
    })

    it('total keluar hanya pengeluaran manual/berulang yang dihitung server/antrean', () => {
      const [group] = groupByDay([
        makeRow({ id: 'expense', amount: 10_000 }),
        makeRow({ id: 'recurring', source: 'recurring', amount: 3_000 }),
        makeRow({ id: 'pending', amount: 2_000, syncState: 'pending' }),
        makeRow({
          id: 'income',
          type: 'income',
          categoryId: null,
          amount: 900,
        }),
        makeRow({
          id: 'transfer',
          type: 'transfer',
          categoryId: null,
          toAccountId: 'acc-2',
          amount: 700,
        }),
        makeRow({ id: 'adjustment', source: 'adjustment', amount: 600 }),
        makeRow({
          id: 'deleted',
          deletedAt: '2026-12-21T05:00:00.000Z',
          syncState: 'conflict',
          amount: 500,
        }),
        makeRow({
          id: 'never-arrived',
          onServer: false,
          syncState: 'rejected',
          amount: 400,
        }),
      ])

      expect(group.outflow).toBe(15_000)
    })
  })

  describe('takeDays', () => {
    const group = (date: string, rows: number): DayGroup => ({
      date,
      rows: Array.from({ length: rows }, (_, index) =>
        makeRow({ id: `${date}-${index}`, occurredOn: date }),
      ),
      outflow: 0,
    })

    it('memotong per hari utuh, tidak di tengah hari', () => {
      const groups = [group('d3', 3), group('d2', 3), group('d1', 3)]

      expect(takeDays(groups, 4).map(({ date }) => date)).toEqual(['d3', 'd2'])
      expect(takeDays(groups, 3).map(({ date }) => date)).toEqual(['d3'])
      expect(takeDays(groups, 100)).toHaveLength(3)
    })
  })

  describe('formInitialOf', () => {
    it('manual expense/income bisa diubah lewat form', () => {
      expect(
        formInitialOf(makeTransactionInput({ amount: 5_000, note: 'bakso' })),
      ).toEqual({
        type: 'expense',
        accountId: 'acc-1',
        categoryId: 'cat-1',
        amount: 5_000,
        occurredOn: '2026-12-21',
        occurredAt: '2026-12-21T10:00:00+07:00',
        note: 'bakso',
      })
    })

    it('transaksi berulang bisa diubah lewat form seperti manual', () => {
      expect(
        formInitialOf(
          makeTransactionInput({ source: 'recurring', note: 'Listrik' }),
        ),
      ).toMatchObject({ type: 'expense', categoryId: 'cat-1', note: 'Listrik' })
      expect(
        formInitialOf(
          makeTransactionInput({
            source: 'recurring',
            type: 'income',
            categoryId: null,
          }),
        ),
      ).toMatchObject({ type: 'income', categoryId: null })
    })

    it('transfer dan penyesuaian saldo belum bisa lewat form', () => {
      expect(
        formInitialOf(
          makeTransactionInput({ type: 'transfer', toAccountId: 'acc-2' }),
        ),
      ).toBeNull()
      expect(
        formInitialOf(makeTransactionInput({ source: 'adjustment' })),
      ).toBeNull()
    })
  })

  describe('rowTitle / rowSubtitle', () => {
    const categories = new Map([['cat-1', 'Makan']])
    const accounts = new Map([
      ['acc-1', 'Dompet'],
      ['acc-2', 'BCA'],
    ])

    it('judul menurut jenis; kategori hilang jatuh ke "Pengeluaran"', () => {
      expect(rowTitle(makeTransactionInput(), categories)).toBe('Makan')
      expect(
        rowTitle(makeTransactionInput({ categoryId: 'cat-x' }), categories),
      ).toBe('Pengeluaran')
      expect(
        rowTitle(
          makeTransactionInput({ type: 'income', categoryId: null }),
          categories,
        ),
      ).toBe('Pemasukan')
      expect(
        rowTitle(makeTransactionInput({ type: 'transfer' }), categories),
      ).toBe('Transfer')
      expect(
        rowTitle(makeTransactionInput({ source: 'adjustment' }), categories),
      ).toBe('Penyesuaian saldo')
    })

    it('subjudul: akun, transfer asal → tujuan, lalu catatan', () => {
      expect(rowSubtitle(makeTransactionInput(), accounts)).toBe('Dompet')
      expect(
        rowSubtitle(makeTransactionInput({ note: 'bakso' }), accounts),
      ).toBe('Dompet · bakso')
      expect(
        rowSubtitle(
          makeTransactionInput({ type: 'transfer', toAccountId: 'acc-2' }),
          accounts,
        ),
      ).toBe('Dompet → BCA')
      expect(rowSubtitle(makeTransactionInput(), new Map())).toBe('')
    })

    it('transaksi berulang: judul kategori, subjudul ditandai "Berulang"', () => {
      const row = makeTransactionInput({ source: 'recurring', note: 'Listrik' })

      expect(rowTitle(row, categories)).toBe('Makan')
      expect(rowSubtitle(row, accounts)).toBe('Dompet · Berulang · Listrik')
    })
  })
})
