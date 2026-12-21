import { NETWORK_ERROR_MESSAGE } from '#/lib/auth'
import { ApiError } from '#/lib/errors/api-error'
import {
  allocationCeiling,
  buildEnvelopeRows,
  defaultAllocations,
  mapEnvelopeError,
  validateAllocation,
  validateMove,
} from '#/routes/(authenticated)/budget/-components/envelopes'
import type { EnvelopeRow } from '#/routes/(authenticated)/budget/-components/envelopes'

import { makeCategory } from '../../lib/categories/fixtures'

function apiError(code: string, attr: string | null, status = 400) {
  return new ApiError(
    {
      type: 'validationError',
      errors: [{ code, detail: code, attr }],
      timestamp: '2026-11-10T03:00:00.000Z',
    },
    status,
  )
}

describe('buildEnvelopeRows', () => {
  it('memuat kategori fleksibel aktif plus yang masih memegang jatah', () => {
    const rows = buildEnvelopeRows(
      [
        makeCategory({ id: 'makan', name: 'Makan' }),
        makeCategory({ id: 'hiburan', name: 'Hiburan' }),
        makeCategory({ id: 'sewa', name: 'Sewa', kind: 'fixed' }),
        makeCategory({ id: 'listrik', name: 'Listrik', kind: 'fixed' }),
        makeCategory({
          id: 'lama',
          name: 'Arisan',
          archivedAt: '2026-10-01T00:00:00.000Z',
        }),
        makeCategory({
          id: 'arsip',
          name: 'Zzz',
          archivedAt: '2026-10-01T00:00:00.000Z',
        }),
      ],
      [
        { categoryId: 'makan', amount: 1_000_000 },
        { categoryId: 'listrik', amount: 200_000 },
        { categoryId: 'lama', amount: 50_000 },
      ],
    )

    expect(rows.map((row) => [row.name, row.amount])).toEqual([
      ['Hiburan', null],
      ['Makan', 1_000_000],
      // Sisa jatah di kategori yang tidak aktif/fleksibel lagi ada di bawah.
      ['Arisan', 50_000],
      ['Listrik', 200_000],
    ])
    expect(rows.find((row) => row.name === 'Listrik')?.flexible).toBe(false)
    expect(rows.find((row) => row.name === 'Arisan')?.archived).toBe(true)
  })
})

describe('defaultAllocations', () => {
  it('hanya kategori fleksibel aktif dengan jatah default', () => {
    expect(
      defaultAllocations([
        makeCategory({ id: 'a', monthlyLimit: 100_000 }),
        makeCategory({ id: 'b', monthlyLimit: null }),
        makeCategory({ id: 'c', kind: 'fixed', monthlyLimit: 300_000 }),
        makeCategory({
          id: 'd',
          monthlyLimit: 400_000,
          archivedAt: '2026-10-01T00:00:00.000Z',
        }),
      ]),
    ).toEqual([{ categoryId: 'a', amount: 100_000 }])
  })
})

describe('allocationCeiling dan validateAllocation', () => {
  it('batas = sisa dana yang belum dijatah ditambah jatah kategori itu sendiri', () => {
    expect(
      allocationCeiling({
        fund: 3_500_000,
        total: 1_000_000,
        current: 400_000,
      }),
    ).toBe(2_900_000)
  })

  it('saat overAllocated, menurunkan atau mempertahankan jatah tetap boleh', () => {
    const over = { fund: 3_500_000, total: 4_000_000, current: 3_000_000 }

    expect(allocationCeiling(over)).toBe(3_000_000)
    expect(validateAllocation({ ...over, amount: 2_000_000 })).toBeUndefined()
    expect(validateAllocation({ ...over, amount: 3_000_000 })).toBeUndefined()
    expect(validateAllocation({ ...over, amount: 3_000_001 })).toMatch(
      /Maksimal Rp\s3\.000\.000/,
    )
  })

  it('F negatif diperlakukan 0, sama dengan server', () => {
    expect(
      validateAllocation({ amount: 1, fund: -500, total: 0, current: 0 }),
    ).toContain('Jatah melebihi dana fleksibel')
  })

  it('menolak kosong dan 0', () => {
    for (const amount of [null, 0]) {
      expect(
        validateAllocation({ amount, fund: 100, total: 0, current: 0 }),
      ).toBe('Isi jatah minimal Rp 1, atau hapus jatah ini.')
    }
  })

  it('tepat di batas diterima', () => {
    expect(
      validateAllocation({
        amount: 3_500_000,
        fund: 3_500_000,
        total: 0,
        current: 0,
      }),
    ).toBeUndefined()
  })
})

describe('validateMove', () => {
  const rows: EnvelopeRow[] = [
    {
      categoryId: 'makan',
      name: 'Makan',
      amount: 500_000,
      archived: false,
      flexible: true,
    },
    {
      categoryId: 'hiburan',
      name: 'Hiburan',
      amount: null,
      archived: false,
      flexible: true,
    },
  ]

  it('menolak isian kosong per field', () => {
    expect(
      validateMove({
        fromCategoryId: '',
        toCategoryId: '',
        amount: null,
        rows,
      }),
    ).toEqual({
      fromCategoryId: 'Pilih kategori asal.',
      toCategoryId: 'Pilih kategori tujuan.',
      amount: 'Isi jumlah yang dipindahkan, minimal Rp 1.',
    })
  })

  it('menolak kategori sama dan jumlah di atas jatah asal', () => {
    const errors = validateMove({
      fromCategoryId: 'makan',
      toCategoryId: 'makan',
      amount: 600_000,
      rows,
    })

    expect(errors.toCategoryId).toBe('Pilih dua kategori yang berbeda.')
    expect(errors.amount).toMatch(/Tersedia Rp\s500\.000/)
  })

  it('jumlah sama dengan jatah asal diterima', () => {
    expect(
      validateMove({
        fromCategoryId: 'makan',
        toCategoryId: 'hiburan',
        amount: 500_000,
        rows,
      }),
    ).toEqual({})
  })
})

describe('mapEnvelopeError', () => {
  it.each([
    ['allocationExceedsFund', 'amount', 'amount'],
    ['allocationSameCategory', 'toCategoryId', 'toCategoryId'],
    ['categoryNotFlexible', 'fromCategoryId', 'fromCategoryId'],
    ['incomeRequired', null, 'form'],
  ] as const)('%s (attr %s) → %s', (code, attr, field) => {
    const result = mapEnvelopeError(apiError(code, attr))

    expect(Object.keys(result)).toEqual([field])
  })

  it('jaringan dan galat tak dikenal punya pesan sendiri', () => {
    expect(mapEnvelopeError(new Error('x')).form).toBe(
      'Terjadi kesalahan. Silakan coba lagi.',
    )
    expect(
      mapEnvelopeError(
        new ApiError(
          {
            type: 'network_error',
            errors: [],
            timestamp: '2026-11-10T03:00:00.000Z',
          },
          0,
        ),
      ).form,
    ).toBe(NETWORK_ERROR_MESSAGE)
  })
})
