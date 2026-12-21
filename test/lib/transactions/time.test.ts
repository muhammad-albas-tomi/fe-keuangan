import { toOffsetIso } from '#/lib/transactions/time'

describe('lib/transactions/time', () => {
  const instant = new Date('2026-12-21T03:04:05.678Z')

  it('menuliskan waktu lokal dengan offset positif', () => {
    expect(toOffsetIso(instant, 7 * 60)).toBe('2026-12-21T10:04:05.678+07:00')
  })

  it('offset negatif dengan menit dan tanggal yang mundur', () => {
    expect(
      toOffsetIso(new Date('2026-12-21T01:00:00.000Z'), -(3 * 60 + 30)),
    ).toBe('2026-12-20T21:30:00.000-03:30')
  })

  it('offset 0 ditulis +00:00 dan tanggal maju melewati tengah malam', () => {
    expect(toOffsetIso(new Date('2026-12-21T20:00:00.000Z'), 5 * 60 + 45)).toBe(
      '2026-12-22T01:45:00.000+05:45',
    )
    expect(toOffsetIso(instant, 0)).toBe('2026-12-21T03:04:05.678+00:00')
  })

  it('bawaan memakai zona perangkat dan hasilnya merujuk instan yang sama', () => {
    jest.spyOn(instant, 'getTimezoneOffset').mockReturnValue(-420)

    const iso = toOffsetIso(instant)

    expect(iso).toBe('2026-12-21T10:04:05.678+07:00')
    expect(Date.parse(iso)).toBe(instant.getTime())
  })
})
