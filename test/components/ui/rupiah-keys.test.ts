import {
  appendRupiahDigits,
  deleteRupiahDigit,
} from '#/components/ui/rupiah-keys'

describe('appendRupiahDigits', () => {
  it('menambah angka di ujung kanan', () => {
    expect(appendRupiahDigits(null, '1')).toEqual({ ok: true, value: 1 })
    expect(appendRupiahDigits(12, '3')).toEqual({ ok: true, value: 123 })
    expect(appendRupiahDigits(15, '000')).toEqual({ ok: true, value: 15000 })
  })

  it('0 dan 000 pada nominal kosong tidak membuat nol di depan', () => {
    expect(appendRupiahDigits(null, '0')).toEqual({ ok: true, value: null })
    expect(appendRupiahDigits(null, '000')).toEqual({ ok: true, value: null })
  })

  it('menolak hasil di atas bilangan bulat aman', () => {
    expect(appendRupiahDigits(Number.MAX_SAFE_INTEGER, '1')).toEqual({
      ok: false,
      reason: 'tooLarge',
    })
    expect(appendRupiahDigits(9_007_199_254_741, '000')).toEqual({
      ok: false,
      reason: 'tooLarge',
    })
  })

  it('menerima nominal tepat di batas aman', () => {
    expect(appendRupiahDigits(900_719_925_474_099, '1')).toEqual({
      ok: true,
      value: Number.MAX_SAFE_INTEGER,
    })
  })
})

describe('deleteRupiahDigit', () => {
  it('membuang satu angka terakhir', () => {
    expect(deleteRupiahDigit(1234)).toBe(123)
    expect(deleteRupiahDigit(15_000)).toBe(1500)
  })

  it('angka terakhir yang dihapus mengembalikan kosong, bukan 0', () => {
    expect(deleteRupiahDigit(7)).toBeNull()
    expect(deleteRupiahDigit(null)).toBeNull()
  })
})
