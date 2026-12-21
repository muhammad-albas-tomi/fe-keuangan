import { formatRupiah, formatThousands, parseRupiahInput } from '#/utils/rupiah'

const NBSP = '\u00a0'

describe('utils/rupiah', () => {
  describe('formatThousands', () => {
    it.each([
      [0, '0'],
      [999, '999'],
      [1000, '1.000'],
      [1500000, '1.500.000'],
      [Number.MAX_SAFE_INTEGER, '9.007.199.254.740.991'],
    ])('%d → %s', (value, expected) => {
      expect(formatThousands(value)).toBe(expected)
    })
  })

  describe('formatRupiah', () => {
    it('memakai simbol Rp, titik ribuan, tanpa desimal', () => {
      expect(formatRupiah(15000)).toBe(`Rp${NBSP}15.000`)
      expect(formatRupiah(0)).toBe(`Rp${NBSP}0`)
    })

    it('menampilkan nilai negatif (mis. saldo minus)', () => {
      expect(formatRupiah(-2500)).toBe(`-Rp${NBSP}2.500`)
    })
  })

  describe('parseRupiahInput', () => {
    it.each([
      ['', null],
      ['   ', null],
      ['Rp', null],
      ['0', 0],
      ['007', 7],
      ['15000', 15000],
      ['15.000', 15000],
      ['1.500.000', 1500000],
      ['Rp 25.000', 25000],
      [`rp${NBSP}25.000`, 25000],
      ['9.007.199.254.740.991', Number.MAX_SAFE_INTEGER],
    ])('%j → %p', (raw, expected) => {
      expect(parseRupiahInput(raw)).toEqual({ ok: true, value: expected })
    })

    it.each(['15,5', '1.000,00', '-5000', '1e3', 'abc', '12a', '+5'])(
      'menolak %j karena bukan integer rupiah',
      (raw) => {
        expect(parseRupiahInput(raw)).toEqual({ ok: false, reason: 'invalid' })
      },
    )

    it.each([
      '9007199254740992',
      '9007199254740993',
      '99999999999999999999',
      '9'.repeat(400),
    ])('menolak %s karena melebihi MAX_SAFE_INTEGER', (raw) => {
      expect(parseRupiahInput(raw)).toEqual({ ok: false, reason: 'tooLarge' })
    })
  })
})
