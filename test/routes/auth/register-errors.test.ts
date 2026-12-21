import { mapRegisterFailure } from '#/routes/(auth)/-components/register-errors'
import {
  normalizeRegisterValues,
  validateRegister,
} from '#/routes/(auth)/-components/validation'

import { failure, networkFailure } from './helpers'

describe('validateRegister', () => {
  const valid = {
    email: 'budi@example.com',
    username: 'budi_01',
    name: 'Budi',
    password: 'rahasia123',
  }

  it('lolos untuk isian yang benar', () => {
    expect(validateRegister(valid)).toEqual({})
  })

  it.each(['ab', 'budi!', 'bu di', 'a'.repeat(31)])(
    'menolak username %p',
    (username) => {
      expect(validateRegister({ ...valid, username })).toHaveProperty(
        'username',
      )
    },
  )

  it('menerima batas username 3 dan 30 karakter', () => {
    expect(validateRegister({ ...valid, username: 'abc' })).toEqual({})
    expect(validateRegister({ ...valid, username: 'a'.repeat(30) })).toEqual({})
  })

  it('sandi 7 karakter ditolak, 8 diterima', () => {
    expect(validateRegister({ ...valid, password: '1234567' })).toHaveProperty(
      'password',
    )
    expect(validateRegister({ ...valid, password: '12345678' })).toEqual({})
  })

  it('menolak email tanpa domain dan nama kosong', () => {
    expect(
      validateRegister({ ...valid, email: 'budi@example', name: '' }),
    ).toEqual({
      email: 'Format email tidak valid.',
      name: 'Nama wajib diisi.',
    })
  })
})

describe('normalizeRegisterValues', () => {
  it('trim email/nama, username huruf kecil, sandi apa adanya', () => {
    expect(
      normalizeRegisterValues({
        email: ' budi@example.com ',
        username: ' Budi.S ',
        name: ' Budi ',
        password: ' rahasia ',
      }),
    ).toEqual({
      email: 'budi@example.com',
      username: 'budi.s',
      name: 'Budi',
      password: ' rahasia ',
    })
  })
})

describe('mapRegisterFailure', () => {
  it('menempelkan emailTaken ke field email', () => {
    const result = failure(
      409,
      'conflict',
      [{ code: 'emailTaken', detail: 'Email taken', attr: 'email' }],
      'Email sudah terdaftar.',
    )

    expect(mapRegisterFailure(result.error, result.message)).toEqual({
      fields: { email: 'Email sudah terdaftar.' },
      form: undefined,
    })
  })

  it('error validasi: pesan per field memakai konteks field', () => {
    const result = failure(
      400,
      'validationError',
      [
        { code: 'matches', detail: 'x', attr: 'username' },
        { code: 'minLength', detail: 'x', attr: 'password' },
        { code: 'isNotEmpty', detail: 'x', attr: 'name' },
      ],
      'gabungan',
    )
    const { fields, form } = mapRegisterFailure(result.error, result.message)

    expect(fields.username).toMatch(/^Username tidak valid/)
    expect(fields.password).toBe('Kata sandi minimal 8 karakter.')
    expect(fields.name).toBe('Wajib diisi.')
    expect(form).toBeUndefined()
  })

  it('tanpa attr (429) menjadi pesan form', () => {
    const result = failure(
      429,
      'throttled',
      [{ code: 'tooManyRequests', detail: 'Too many', attr: null }],
      'x',
    )

    expect(mapRegisterFailure(result.error, result.message)).toEqual({
      fields: {},
      form: 'Terlalu banyak percobaan. Tunggu sebentar lalu coba lagi.',
    })
  })

  it('error jaringan memakai pesan dari aksi', () => {
    const result = networkFailure('Tidak dapat terhubung.')

    expect(mapRegisterFailure(result.error, result.message)).toEqual({
      fields: {},
      form: 'Tidak dapat terhubung.',
    })
  })
})
