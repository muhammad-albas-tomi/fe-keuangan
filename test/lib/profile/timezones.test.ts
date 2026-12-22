import { formatLongDate, getTimeZoneOptions } from '#/lib/profile/timezones'

describe('lib/profile/timezones', () => {
  it('tiga zona Indonesia di atas, lalu sisanya terurut tanpa duplikat', () => {
    const options = getTimeZoneOptions('Asia/Jakarta')
    const values = options.map((option) => option.value)

    expect(values.slice(0, 3)).toEqual([
      'Asia/Jakarta',
      'Asia/Makassar',
      'Asia/Jayapura',
    ])
    expect(options[0].label).toBe('Asia/Jakarta (WIB)')
    expect(new Set(values).size).toBe(values.length)
    expect(values).toContain('Europe/London')
    expect(values.slice(3)).toEqual([...values.slice(3)].sort())
  })

  it('zona saat ini yang tidak dikenal peramban tetap bisa dipilih', () => {
    const values = getTimeZoneOptions('Zona/Kuno').map((o) => o.value)

    expect(values).toContain('Zona/Kuno')
  })

  it('zona efektif dan tertunda yang tidak dikenal sama-sama ada di daftar', () => {
    const values = getTimeZoneOptions('Zona/Kuno', 'Zona/Lain').map(
      (o) => o.value,
    )

    expect(values).toEqual(expect.arrayContaining(['Zona/Kuno', 'Zona/Lain']))
  })

  it('tanggal lokal tidak bergeser oleh zona perangkat', () => {
    expect(formatLongDate('2026-12-23')).toBe('Rabu, 23 Desember 2026')
    expect(formatLongDate('2027-01-01')).toBe('Jumat, 1 Januari 2027')
  })

  it('tanpa Intl.supportedValuesOf: hanya zona Indonesia', () => {
    const original = Intl.supportedValuesOf

    Object.defineProperty(Intl, 'supportedValuesOf', {
      configurable: true,
      value: undefined,
    })

    try {
      expect(getTimeZoneOptions('Asia/Makassar').map((o) => o.value)).toEqual([
        'Asia/Jakarta',
        'Asia/Makassar',
        'Asia/Jayapura',
      ])
    } finally {
      Object.defineProperty(Intl, 'supportedValuesOf', {
        configurable: true,
        value: original,
      })
    }
  })

  it('label memakai spasi pengganti garis bawah, nilai tetap IANA', () => {
    const option = getTimeZoneOptions('Asia/Jakarta').find(
      (o) => o.value === 'America/New_York',
    )

    expect(option?.label).toBe('America/New York')
  })
})
