import { AxiosError } from 'axios'

import { NETWORK_ERROR_MESSAGE } from '#/lib/auth'
import { ApiError } from '#/lib/errors/api-error'
import {
  diffProfile,
  mapProfileError,
  toFormValues,
  validateProfile,
} from '#/lib/profile/form'

import { makeUser } from '../auth/fixtures'

function apiError(
  errors: Array<{ code: string; attr: string | null; detail?: string }>,
) {
  return new ApiError(
    {
      type: 'validationError',
      errors: errors.map((error) => ({ detail: 'x', ...error })),
      timestamp: '2026-12-21T03:00:00.000Z',
    },
    400,
  )
}

describe('lib/profile/form', () => {
  const user = makeUser()

  describe('validateProfile', () => {
    it('nilai profil yang sah tidak menghasilkan error', () => {
      expect(validateProfile(toFormValues(user))).toEqual({})
    })

    it('nama kosong atau lebih dari 100 karakter', () => {
      const base = toFormValues(user)

      expect(validateProfile({ ...base, name: '   ' }).name).toBe(
        'Nama wajib diisi.',
      )
      expect(validateProfile({ ...base, name: 'a'.repeat(100) }).name).toBe(
        undefined,
      )
      expect(validateProfile({ ...base, name: 'a'.repeat(101) }).name).toBe(
        'Nama maksimal 100 karakter.',
      )
    })

    it.each(['ab', 'a'.repeat(31), 'bud i', 'Budi!', 'bud-i'])(
      'username tidak valid: %s',
      (username) => {
        expect(
          validateProfile({ ...toFormValues(user), username }).username,
        ).toMatch(/^Username 3–30 karakter/)
      },
    )

    it('username dinormalisasi (trim + huruf kecil) sebelum diperiksa', () => {
      expect(
        validateProfile({ ...toFormValues(user), username: '  Budi_1.x ' }),
      ).toEqual({})
      expect(
        validateProfile({ ...toFormValues(user), username: ' ' }).username,
      ).toBe('Username wajib diisi.')
    })

    it('zona waktu kosong dan tanggal di luar 1–31', () => {
      const base = toFormValues(user)

      expect(validateProfile({ ...base, timezone: '' }).timezone).toBe(
        'Pilih zona waktu.',
      )

      for (const periodStartDay of ['0', '32', '1.5', '']) {
        expect(
          validateProfile({ ...base, periodStartDay }).periodStartDay,
        ).toBe('Pilih tanggal 1–31.')
      }
    })
  })

  describe('diffProfile', () => {
    it('tanpa perubahan: objek kosong (tidak ada PATCH)', () => {
      expect(diffProfile(user, toFormValues(user))).toEqual({})
    })

    it('hanya field yang berubah, ternormalisasi dan bertipe angka', () => {
      expect(
        diffProfile(user, {
          name: '  Budi Santoso ',
          username: ' BUDI ',
          timezone: 'Asia/Makassar',
          periodStartDay: '25',
        }),
      ).toEqual({
        name: 'Budi Santoso',
        timezone: 'Asia/Makassar',
        periodStartDay: 25,
      })
    })

    it('ada zona tertunda: isian menampilkannya; memilih zona efektif mengirim zona efektif (hapus pending)', () => {
      const withPending = makeUser({
        pendingTimezone: {
          timezone: 'Asia/Makassar',
          effectiveOn: '2026-12-23',
        },
      })
      const values = toFormValues(withPending)

      expect(values.timezone).toBe('Asia/Makassar')
      expect(diffProfile(withPending, values)).toEqual({})
      expect(
        diffProfile(withPending, { ...values, timezone: 'Asia/Jakarta' }),
      ).toEqual({ timezone: 'Asia/Jakarta' })
      expect(
        diffProfile(withPending, { ...values, timezone: 'Asia/Jayapura' }),
      ).toEqual({ timezone: 'Asia/Jayapura' })
    })
  })

  describe('mapProfileError', () => {
    it('usernameTaken tampil di field username walau attr kosong', () => {
      expect(
        mapProfileError(apiError([{ code: 'usernameTaken', attr: null }])),
      ).toEqual({
        fields: { username: 'Username sudah dipakai.' },
        general: null,
      })
    })

    it('error validasi ber-attr tampil di field masing-masing', () => {
      const { fields, general } = mapProfileError(
        apiError([
          { code: 'isTimeZone', attr: 'timezone' },
          { code: 'max', attr: 'periodStartDay' },
          { code: 'matches', attr: 'username' },
        ]),
      )

      expect(fields).toEqual({
        timezone: 'Zona waktu tidak valid.',
        periodStartDay: 'Nilai terlalu besar.',
        username: 'Format isian tidak valid.',
      })
      expect(general).toBeNull()
    })

    it('error tanpa field dikenal menjadi pesan umum, kode tak dikenal memakai detail server', () => {
      expect(
        mapProfileError(
          apiError([
            { code: 'whitelistValidation', attr: 'foo' },
            { code: 'aneh', attr: null, detail: 'Detail dari server' },
          ]),
        ),
      ).toEqual({
        fields: {},
        general: 'Ada isian yang tidak dikenali. Detail dari server',
      })
    })

    it('tanpa respons: pesan jaringan', () => {
      const error = ApiError.fromAxiosError(
        new AxiosError('Network Error', AxiosError.ERR_NETWORK),
      )

      expect(mapProfileError(error)).toEqual({
        fields: {},
        general: NETWORK_ERROR_MESSAGE,
      })
    })
  })
})
