import { buildPatch, validateCategoryInput } from '#/lib/categories/form'

import { makeCategory } from './fixtures'

describe('validateCategoryInput', () => {
  it('menerima nama valid dengan jatah kosong', () => {
    expect(
      validateCategoryInput({
        name: 'Kopi',
        kind: 'flexible',
        monthlyLimit: null,
      }),
    ).toEqual({})
  })

  it('menolak nama kosong/spasi dan nama lebih dari 50 karakter', () => {
    const base = { kind: 'flexible', monthlyLimit: null } as const

    expect(validateCategoryInput({ ...base, name: '   ' }).name).toBe(
      'Nama kategori wajib diisi.',
    )
    expect(validateCategoryInput({ ...base, name: 'x'.repeat(51) }).name).toBe(
      'Nama maksimal 50 karakter.',
    )
    expect(validateCategoryInput({ ...base, name: 'x'.repeat(50) })).toEqual({})
  })

  it('menolak jatah 0 tetapi menerima 1', () => {
    const base = { name: 'Kopi', kind: 'fixed' } as const

    expect(
      validateCategoryInput({ ...base, monthlyLimit: 0 }).monthlyLimit,
    ).toBe('Jatah minimal Rp 1, atau kosongkan.')
    expect(validateCategoryInput({ ...base, monthlyLimit: 1 })).toEqual({})
  })
})

describe('buildPatch', () => {
  const category = makeCategory({ name: 'Makan', monthlyLimit: 500_000 })

  it('kosong bila tidak ada yang berubah (nama dibandingkan setelah trim)', () => {
    expect(
      buildPatch(category, {
        name: ' Makan ',
        kind: 'flexible',
        monthlyLimit: 500_000,
      }),
    ).toEqual({})
  })

  it('hanya memuat field yang berubah; jatah dihapus menjadi null', () => {
    expect(
      buildPatch(category, {
        name: 'Makan',
        kind: 'fixed',
        monthlyLimit: null,
      }),
    ).toEqual({ kind: 'fixed', monthlyLimit: null })
    expect(
      buildPatch(category, {
        name: 'Makan siang',
        kind: 'flexible',
        monthlyLimit: 500_000,
      }),
    ).toEqual({ name: 'Makan siang' })
  })
})
