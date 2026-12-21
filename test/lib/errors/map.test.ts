import { getMessageByCode } from '#/lib/errors/map'

describe('errors/map', () => {
  it('memetakan kode error ke pesan yang dikenal', () => {
    expect(getMessageByCode('USER_NOT_FOUND')).toBe('Pengguna tidak ditemukan.')
  })

  it('memakai fallback bawaan untuk kode yang tidak terdaftar', () => {
    expect(getMessageByCode('KODE_APA_AJA')).toBe(
      'Terjadi kesalahan. Silakan coba lagi.',
    )
  })

  it('memakai fallback kustom untuk kode tidak valid', () => {
    expect(getMessageByCode(null, 'fallback')).toBe('fallback')
    expect(getMessageByCode(undefined, 'fallback')).toBe('fallback')
    expect(getMessageByCode(123, 'fallback')).toBe('fallback')
    expect(getMessageByCode('', 'fallback')).toBe('fallback')
    expect(getMessageByCode('   ', 'fallback')).toBe('fallback')
  })
})
