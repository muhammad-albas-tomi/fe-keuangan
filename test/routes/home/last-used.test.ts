import { findLastUsed } from '#/routes/(authenticated)/-components/last-used'
import { makeRow } from '../../lib/transactions/fixtures'

describe('findLastUsed', () => {
  it('tanpa riwayat: tidak ada akun/kategori terakhir', () => {
    expect(findLastUsed([])).toEqual({ accountId: null, categoryId: null })
  })

  it('memakai waktu dibuat, bukan tanggal transaksi (catatan tanggal lampau)', () => {
    const rows = [
      makeRow({
        id: 'baru-dicatat',
        accountId: 'bca',
        categoryId: 'bensin',
        occurredOn: '2026-12-01',
        createdAt: '2026-12-21T10:00:00.000Z',
      }),
      makeRow({
        id: 'lama-dicatat',
        accountId: 'dompet',
        categoryId: 'makan',
        occurredOn: '2026-12-20',
        createdAt: '2026-12-20T10:00:00.000Z',
      }),
    ]

    expect(findLastUsed(rows)).toEqual({
      accountId: 'bca',
      categoryId: 'bensin',
    })
  })

  it('pemasukan menentukan akun terakhir tetapi bukan kategori', () => {
    const rows = [
      makeRow({
        id: 'gaji',
        type: 'income',
        accountId: 'bca',
        categoryId: null,
        createdAt: '2026-12-21T10:00:00.000Z',
      }),
      makeRow({
        id: 'makan',
        accountId: 'dompet',
        categoryId: 'makan',
        createdAt: '2026-12-20T10:00:00.000Z',
      }),
    ]

    expect(findLastUsed(rows)).toEqual({
      accountId: 'bca',
      categoryId: 'makan',
    })
  })

  it('transfer, penyesuaian, dan transaksi terhapus diabaikan', () => {
    const rows = [
      makeRow({
        id: 'transfer',
        type: 'transfer',
        accountId: 'bca',
        toAccountId: 'dompet',
        categoryId: null,
        createdAt: '2026-12-21T12:00:00.000Z',
      }),
      makeRow({
        id: 'koreksi',
        source: 'adjustment',
        accountId: 'bca',
        categoryId: null,
        createdAt: '2026-12-21T11:00:00.000Z',
      }),
      makeRow({
        id: 'terhapus',
        accountId: 'bca',
        categoryId: 'bensin',
        createdAt: '2026-12-21T10:00:00.000Z',
        deletedAt: '2026-12-21T10:30:00.000Z',
      }),
      makeRow({
        id: 'asli',
        accountId: 'dompet',
        categoryId: 'makan',
        createdAt: '2026-12-20T10:00:00.000Z',
      }),
    ]

    expect(findLastUsed(rows)).toEqual({
      accountId: 'dompet',
      categoryId: 'makan',
    })
  })
})
