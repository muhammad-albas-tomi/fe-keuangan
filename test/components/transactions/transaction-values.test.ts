import {
  isLocalDate,
  orderCategories,
  resolveDefaultAccountId,
  selectableAccounts,
  shiftLocalDate,
  toOffsetISOString,
  validateTransactionForm,
} from '#/components/transactions/transaction-values'
import type { TransactionFormValues } from '#/components/transactions/transaction-values'

import { makeAccount } from '../../lib/accounts/fixtures'
import { makeCategory } from '../../lib/categories/fixtures'

// Pola ISO ber-offset yang sama dengan engine (BE memakainya untuk `occurredAt`).
const ISO_OFFSET =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/

afterEach(() => jest.restoreAllMocks())

describe('toOffsetISOString', () => {
  it('memakai offset perangkat dan bergeser ke tanggal lokal', () => {
    // WIB: getTimezoneOffset() = -420. 20:30Z = 03:30 hari berikutnya.
    jest.spyOn(Date.prototype, 'getTimezoneOffset').mockReturnValue(-420)

    const result = toOffsetISOString(new Date('2026-12-21T20:30:15.042Z'))

    expect(result).toBe('2026-12-22T03:30:15.042+07:00')
    expect(result).toMatch(ISO_OFFSET)
  })

  it('offset negatif dan tidak bulat jam ditulis dengan tanda dan menit', () => {
    jest.spyOn(Date.prototype, 'getTimezoneOffset').mockReturnValue(210)

    expect(toOffsetISOString(new Date('2026-01-01T01:00:00.000Z'))).toBe(
      '2025-12-31T21:30:00.000-03:30',
    )
  })

  it('UTC memakai +00:00', () => {
    jest.spyOn(Date.prototype, 'getTimezoneOffset').mockReturnValue(0)

    expect(toOffsetISOString(new Date('2026-06-05T00:00:00.000Z'))).toBe(
      '2026-06-05T00:00:00.000+00:00',
    )
  })
})

describe('shiftLocalDate / isLocalDate', () => {
  it('menggeser melewati batas bulan, tahun, dan kabisat', () => {
    expect(shiftLocalDate('2026-12-31', 1)).toBe('2027-01-01')
    expect(shiftLocalDate('2028-02-28', 1)).toBe('2028-02-29')
    expect(shiftLocalDate('2026-03-01', -1)).toBe('2026-02-28')
  })

  it('menolak tanggal yang tidak ada di kalender', () => {
    expect(isLocalDate('2026-12-21')).toBe(true)
    expect(isLocalDate('2026-02-30')).toBe(false)
    expect(isLocalDate('2026-13-01')).toBe(false)
    expect(isLocalDate('21-12-2026')).toBe(false)
    expect(isLocalDate('')).toBe(false)
  })
})

describe('orderCategories', () => {
  const makan = makeCategory({ id: 'makan', name: 'Makan' })
  const bensin = makeCategory({ id: 'bensin', name: 'Bensin' })
  const listrik = makeCategory({
    id: 'listrik',
    name: 'Listrik',
    kind: 'fixed',
  })
  const sewa = makeCategory({ id: 'sewa', name: 'Sewa', kind: 'fixed' })
  const lama = makeCategory({
    id: 'lama',
    name: 'Lama',
    archivedAt: '2026-01-01T00:00:00.000Z',
  })

  it('fleksibel urut nama di atas, tetap di bawah', () => {
    const { primary, fixed } = orderCategories(
      [sewa, makan, listrik, bensin],
      null,
      null,
    )

    expect(primary.map((c) => c.id)).toEqual(['bensin', 'makan'])
    expect(fixed.map((c) => c.id)).toEqual(['listrik', 'sewa'])
  })

  it('kategori terakhir dipakai paling depan, juga bila tetap', () => {
    expect(
      orderCategories([makan, bensin], 'makan', null).primary.map((c) => c.id),
    ).toEqual(['makan', 'bensin'])

    const { primary, fixed } = orderCategories(
      [makan, listrik],
      'listrik',
      null,
    )

    expect(primary.map((c) => c.id)).toEqual(['listrik', 'makan'])
    expect(fixed).toEqual([])
  })

  it('arsip disembunyikan kecuali sedang terpilih', () => {
    expect(orderCategories([makan, lama], null, null).primary).toEqual([makan])
    expect(orderCategories([makan, lama], null, 'lama').primary).toContain(lama)
  })
})

describe('akun', () => {
  const dompet = makeAccount({ id: 'dompet' })
  const bank = makeAccount({ id: 'bank' })
  const lama = makeAccount({
    id: 'lama',
    archivedAt: '2026-01-01T00:00:00.000Z',
  })

  it('akun awal: terakhir dipakai bila aktif, selain itu yang aktif pertama', () => {
    expect(resolveDefaultAccountId([dompet, bank], 'bank')).toBe('bank')
    expect(resolveDefaultAccountId([lama, dompet, bank], 'lama')).toBe('dompet')
    expect(resolveDefaultAccountId([dompet, bank], 'hilang')).toBe('dompet')
    expect(resolveDefaultAccountId([dompet], undefined)).toBe('dompet')
    expect(resolveDefaultAccountId([lama], null)).toBeNull()
    expect(resolveDefaultAccountId([], null)).toBeNull()
  })

  it('akun arsip hanya muncul bila sedang terpilih', () => {
    expect(selectableAccounts([dompet, lama], null)).toEqual([dompet])
    expect(selectableAccounts([dompet, lama], 'lama')).toEqual([dompet, lama])
  })
})

describe('validateTransactionForm', () => {
  const context = {
    today: '2026-12-21',
    occurredAt: '2026-12-21T09:30:00.000+07:00',
  }
  const valid: TransactionFormValues = {
    type: 'expense',
    amount: 15_000,
    accountId: 'acc-1',
    categoryId: 'cat-1',
    occurredOn: '2026-12-21',
    note: '',
  }

  it('membentuk TransactionInput manual; catatan kosong menjadi null', () => {
    expect(validateTransactionForm(valid, context)).toEqual({
      ok: true,
      input: {
        type: 'expense',
        source: 'manual',
        accountId: 'acc-1',
        toAccountId: null,
        categoryId: 'cat-1',
        amount: 15_000,
        occurredOn: '2026-12-21',
        occurredAt: '2026-12-21T09:30:00.000+07:00',
        note: null,
      },
    })
  })

  it('catatan di-trim; pemasukan membuang kategori', () => {
    const result = validateTransactionForm(
      { ...valid, type: 'income', note: '  gaji  ' },
      context,
    )

    expect(result).toMatchObject({
      ok: true,
      input: { type: 'income', categoryId: null, note: 'gaji' },
    })
  })

  it('pemasukan tidak butuh kategori, pengeluaran butuh', () => {
    expect(
      validateTransactionForm(
        { ...valid, type: 'income', categoryId: null },
        context,
      ).ok,
    ).toBe(true)
    expect(
      validateTransactionForm({ ...valid, categoryId: null }, context),
    ).toEqual({ ok: false, errors: { categoryId: 'Pilih kategorinya.' } })
  })

  it('nominal dan akun wajib', () => {
    expect(
      validateTransactionForm(
        { ...valid, amount: null, accountId: null },
        context,
      ),
    ).toEqual({
      ok: false,
      errors: { amount: 'Isi nominalnya dulu.', accountId: 'Pilih akunnya.' },
    })
  })

  it('tanggal: besok boleh, lusa tidak, kosong/sebelum 2000 tidak', () => {
    const errorFor = (occurredOn: string) => {
      const result = validateTransactionForm({ ...valid, occurredOn }, context)

      return result.ok ? null : result.errors.occurredOn
    }

    expect(errorFor('2026-12-22')).toBeNull()
    expect(errorFor('2026-12-23')).toBe('Tanggal tidak boleh lebih dari besok.')
    expect(errorFor('1999-12-31')).toBe('Tanggal terlalu lama.')
    expect(errorFor('')).toBe('Isi tanggal yang valid.')
    expect(errorFor('2026-02-30')).toBe('Isi tanggal yang valid.')
  })

  it('catatan dihitung setelah trim: 200 boleh, 201 tidak', () => {
    const okResult = validateTransactionForm(
      { ...valid, note: ` ${'a'.repeat(200)} ` },
      context,
    )
    const tooLong = validateTransactionForm(
      { ...valid, note: 'a'.repeat(201) },
      context,
    )

    expect(okResult.ok).toBe(true)
    expect(tooLong).toEqual({
      ok: false,
      errors: { note: 'Catatan maksimal 200 karakter.' },
    })
  })
})
