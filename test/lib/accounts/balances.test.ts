import { resolveBalances } from '#/lib/accounts/balances'

import { makeAccount, makeRow } from '../transactions/fixtures'

const dompet = makeAccount({
  id: 'dompet',
  openingBalance: 100_000,
  balance: 90_000,
})
const bca = makeAccount({
  id: 'bca',
  openingBalance: 500_000,
  balance: 500_000,
})

describe('resolveBalances', () => {
  const rows = [
    makeRow({
      id: 't-1',
      type: 'transfer',
      accountId: 'bca',
      toAccountId: 'dompet',
      amount: 200_000,
      categoryId: null,
    }),
    makeRow({
      id: 't-2',
      type: 'expense',
      accountId: 'dompet',
      amount: 30_000,
    }),
  ]

  it('sebelum pull awal selesai memakai balance server, bukan cermin parsial', () => {
    const balances = resolveBalances([dompet, bca], rows, false)

    expect(balances.get('dompet')).toBe(90_000)
    expect(balances.get('bca')).toBe(500_000)
  })

  it('setelah pull awal menghitung lokal: awal ± transfer − pengeluaran', () => {
    const balances = resolveBalances([dompet, bca], rows, true)

    expect(balances.get('dompet')).toBe(100_000 + 200_000 - 30_000)
    expect(balances.get('bca')).toBe(500_000 - 200_000)
  })

  it('transaksi pending ikut dihitung, ditolak yang tak pernah sampai ke server tidak', () => {
    const balances = resolveBalances(
      [dompet],
      [
        makeRow({
          id: 'p',
          accountId: 'dompet',
          amount: 10_000,
          syncState: 'pending',
          onServer: false,
        }),
        makeRow({
          id: 'r',
          accountId: 'dompet',
          amount: 5_000,
          syncState: 'rejected',
          onServer: false,
        }),
      ],
      true,
    )

    expect(balances.get('dompet')).toBe(90_000)
  })

  it('daftar transaksi belum dibaca: balance server dipakai walau initialPulled', () => {
    expect(resolveBalances([dompet], undefined, true).get('dompet')).toBe(
      90_000,
    )
  })
})
