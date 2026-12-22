import { accountBalances, flexibleSpending } from '#/lib/transactions/selectors'

import { makeAccount, makeCategory, makeRow } from './fixtures'

// Tabel kasus ini dipakai ulang oleh e2e BE (saldo F04-4 dan `flexibleSpent`
// §3.5). Ubah keduanya bersamaan.
describe('lib/transactions/selectors', () => {
  describe('accountBalances (F04-4)', () => {
    const accounts = [
      makeAccount({ id: 'cash', openingBalance: 100_000 }),
      makeAccount({ id: 'bank', openingBalance: 500_000 }),
      makeAccount({ id: 'empty', openingBalance: 0 }),
    ]

    it('akun tanpa transaksi = saldo awal', () => {
      expect(accountBalances(accounts, [])).toEqual(
        new Map([
          ['cash', 100_000],
          ['bank', 500_000],
          ['empty', 0],
        ]),
      )
    })

    it('income, expense, transfer keluar-masuk, dan penyesuaian', () => {
      const view = [
        makeRow({
          id: '1',
          type: 'income',
          accountId: 'cash',
          categoryId: null,
          amount: 50_000,
        }),
        makeRow({
          id: '2',
          type: 'expense',
          accountId: 'cash',
          amount: 20_000,
        }),
        makeRow({
          id: '3',
          type: 'transfer',
          accountId: 'bank',
          toAccountId: 'cash',
          categoryId: null,
          amount: 200_000,
        }),
        // penyesuaian dihitung sebagai income/expense
        makeRow({
          id: '4',
          type: 'income',
          source: 'adjustment',
          accountId: 'bank',
          categoryId: null,
          amount: 7_000,
        }),
        makeRow({
          id: '5',
          type: 'expense',
          source: 'adjustment',
          accountId: 'cash',
          categoryId: null,
          amount: 3_000,
        }),
      ]
      const balances = accountBalances(accounts, view)

      // cash: 100.000 + 50.000 − 20.000 + 200.000 − 3.000
      expect(balances.get('cash')).toBe(327_000)
      // bank: 500.000 − 200.000 + 7.000
      expect(balances.get('bank')).toBe(307_000)
      expect(balances.get('empty')).toBe(0)
    })

    it('tombstone tidak dihitung', () => {
      const view = [
        makeRow({
          accountId: 'cash',
          amount: 20_000,
          deletedAt: '2026-12-21T04:00:00.000Z',
        }),
      ]

      expect(accountBalances(accounts, view).get('cash')).toBe(100_000)
    })

    it('pending dihitung (overlay); rejected yang tak pernah sampai ke server tidak', () => {
      const view = [
        makeRow({
          id: 'p',
          accountId: 'cash',
          amount: 10_000,
          syncState: 'pending',
          onServer: false,
        }),
        makeRow({
          id: 'r',
          accountId: 'cash',
          amount: 5_000,
          syncState: 'rejected',
          onServer: false,
        }),
      ]

      expect(accountBalances(accounts, view).get('cash')).toBe(90_000)
    })

    it('rejected/conflict pada baris yang ada di server tetap dihitung dengan data server', () => {
      const view = [
        makeRow({
          id: 'a',
          accountId: 'cash',
          amount: 10_000,
          syncState: 'rejected',
          onServer: true,
        }),
        makeRow({
          id: 'b',
          accountId: 'cash',
          amount: 1_000,
          syncState: 'conflict',
          onServer: true,
        }),
      ]

      expect(accountBalances(accounts, view).get('cash')).toBe(89_000)
    })

    it('akun yang tidak ada di daftar diabaikan tanpa error; saldo bisa negatif', () => {
      const view = [
        makeRow({ id: 'a', accountId: 'ghost', amount: 1 }),
        makeRow({ id: 'b', accountId: 'empty', amount: 4_000 }),
      ]
      const balances = accountBalances(accounts, view)

      expect(balances.has('ghost')).toBe(false)
      expect(balances.get('empty')).toBe(-4_000)
    })
  })

  describe('flexibleSpending (U, F06-2)', () => {
    const categories = [
      makeCategory({ id: 'flex', kind: 'flexible' }),
      makeCategory({ id: 'fix', kind: 'fixed' }),
    ]
    const range = { periodStart: '2026-12-01', today: '2026-12-21' }

    function expense(id: string, over: Parameters<typeof makeRow>[0] = {}) {
      return makeRow({
        id,
        type: 'expense',
        categoryId: 'flex',
        amount: 1_000,
        ...over,
      })
    }

    it('membagi U_prev (periodStart..today−1) dan s (today)', () => {
      const view = [
        expense('a', { occurredOn: '2026-12-01', amount: 1_000 }),
        expense('b', { occurredOn: '2026-12-20', amount: 2_000 }),
        expense('c', { occurredOn: '2026-12-21', amount: 4_000 }),
      ]

      expect(flexibleSpending(view, categories, range)).toEqual({
        spentBeforeToday: 3_000,
        spentToday: 4_000,
      })
    })

    it('pengeluaran berulang (hasil worker) menambah U seperti manual (BR-2)', () => {
      const view = [
        expense('r1', {
          source: 'recurring',
          occurredOn: '2026-12-20',
          amount: 2_000,
        }),
        expense('r2', {
          source: 'recurring',
          occurredOn: '2026-12-21',
          amount: 4_000,
        }),
        expense('r-fixed', {
          source: 'recurring',
          categoryId: 'fix',
          occurredOn: '2026-12-21',
        }),
      ]

      expect(flexibleSpending(view, categories, range)).toEqual({
        spentBeforeToday: 2_000,
        spentToday: 4_000,
      })
    })

    it('di luar periode (sebelum periodStart) dan besok tidak dihitung', () => {
      const view = [
        expense('a', { occurredOn: '2026-11-30' }),
        expense('b', { occurredOn: '2026-12-22' }),
      ]

      expect(flexibleSpending(view, categories, range)).toEqual({
        spentBeforeToday: 0,
        spentToday: 0,
      })
    })

    it('kategori tetap, penyesuaian, transfer, income, dan tanpa kategori tidak dihitung', () => {
      const view = [
        expense('fixed', { categoryId: 'fix', occurredOn: '2026-12-20' }),
        expense('adj', {
          source: 'adjustment',
          categoryId: null,
          occurredOn: '2026-12-20',
        }),
        expense('adj-cat', { source: 'adjustment', occurredOn: '2026-12-20' }),
        makeRow({
          id: 'tr',
          type: 'transfer',
          categoryId: null,
          toAccountId: 'acc-2',
          occurredOn: '2026-12-20',
        }),
        makeRow({
          id: 'in',
          type: 'income',
          categoryId: null,
          occurredOn: '2026-12-20',
        }),
        expense('none', { categoryId: null, occurredOn: '2026-12-20' }),
        expense('unknown', { categoryId: 'ghost', occurredOn: '2026-12-20' }),
      ]

      expect(flexibleSpending(view, categories, range)).toEqual({
        spentBeforeToday: 0,
        spentToday: 0,
      })
    })

    it('tombstone tidak dihitung; pending dihitung; rejected lokal tidak', () => {
      const view = [
        expense('del', {
          deletedAt: '2026-12-21T04:00:00.000Z',
          occurredOn: '2026-12-20',
        }),
        expense('pend', {
          syncState: 'pending',
          onServer: false,
          occurredOn: '2026-12-21',
          amount: 700,
        }),
        expense('rej', {
          syncState: 'rejected',
          onServer: false,
          occurredOn: '2026-12-21',
        }),
      ]

      expect(flexibleSpending(view, categories, range)).toEqual({
        spentBeforeToday: 0,
        spentToday: 700,
      })
    })

    it('kind yang berlaku sekarang dipakai untuk seluruh periode (A-17)', () => {
      const view = [
        expense('a', {
          categoryId: 'x',
          occurredOn: '2026-12-05',
          amount: 9_000,
        }),
      ]

      expect(
        flexibleSpending(
          view,
          [makeCategory({ id: 'x', kind: 'fixed' })],
          range,
        ).spentBeforeToday,
      ).toBe(0)
      expect(
        flexibleSpending(
          view,
          [makeCategory({ id: 'x', kind: 'flexible' })],
          range,
        ).spentBeforeToday,
      ).toBe(9_000)
    })

    it('kategori yang diarsip tetap dihitung bila fleksibel', () => {
      const view = [
        expense('a', { categoryId: 'old', occurredOn: '2026-12-05' }),
      ]
      const archived = [
        makeCategory({
          id: 'old',
          kind: 'flexible',
          archivedAt: '2026-12-10T00:00:00.000Z',
        }),
      ]

      expect(flexibleSpending(view, archived, range).spentBeforeToday).toBe(
        1_000,
      )
    })
  })
})
