import {
  diffAccount,
  toAccountFormErrors,
  validateAccountForm,
} from '#/lib/accounts/form'
import { NETWORK_ERROR_MESSAGE } from '#/lib/auth'

import { apiError, makeAccount, networkApiError } from './fixtures'

const VALID = {
  name: 'Dompet',
  type: 'cash',
  openingBalance: 0,
  icon: 'cash',
} as const

describe('validateAccountForm', () => {
  it('nama di-trim dan saldo awal 0 diterima', () => {
    expect(validateAccountForm({ ...VALID, name: '  Dompet  ' })).toEqual({
      ok: true,
      input: VALID,
    })
  })

  it('nama kosong, nama > 50 karakter, dan saldo kosong ditolak per field', () => {
    expect(
      validateAccountForm({ ...VALID, name: '   ', openingBalance: null }),
    ).toEqual({
      ok: false,
      errors: {
        name: 'Nama wajib diisi.',
        openingBalance: 'Isi saldo awal. Tulis 0 bila belum ada saldo.',
      },
    })
    expect(validateAccountForm({ ...VALID, name: 'x'.repeat(51) })).toEqual({
      ok: false,
      errors: { name: 'Nama maksimal 50 karakter.' },
    })
  })
})

describe('diffAccount', () => {
  it('hanya memuat field yang berubah', () => {
    const account = makeAccount()

    expect(
      diffAccount(account, {
        name: 'Dompet',
        type: 'cash',
        openingBalance: 75_000,
        icon: 'wallet',
      }),
    ).toEqual({ openingBalance: 75_000 })
    expect(
      diffAccount(account, {
        name: 'Baru',
        type: 'bank',
        openingBalance: 50_000,
        icon: 'bank',
      }),
    ).toEqual({ name: 'Baru', type: 'bank', icon: 'bank' })
    expect(
      diffAccount(account, {
        name: 'Dompet',
        type: 'cash',
        openingBalance: 50_000,
        icon: 'wallet',
      }),
    ).toEqual({})
  })
})

describe('toAccountFormErrors', () => {
  it('409 accountNameTaken menempel di field name', () => {
    expect(
      toAccountFormErrors(
        apiError(409, [{ code: 'accountNameTaken', attr: 'name' }]),
      ),
    ).toEqual({ name: 'Nama akun/dompet sudah dipakai.' })
  })

  it('error validasi dipetakan per field; yang tak berfield jadi pesan form', () => {
    expect(
      toAccountFormErrors(
        apiError(400, [
          { code: 'min', attr: 'openingBalance' },
          { code: 'matches', attr: 'icon' },
          { code: 'whitelistValidation', attr: 'archivedAt' },
          { code: 'isIn', attr: 'type' },
        ]),
      ),
    ).toEqual({
      openingBalance: 'Nilai terlalu kecil.',
      icon: 'Format isian tidak valid.',
      type: 'Pilihan tidak valid.',
      form: 'Ada isian yang tidak dikenali.',
    })
  })

  it('tanpa respons → pesan jaringan; selain ApiError → pesan umum', () => {
    expect(toAccountFormErrors(networkApiError())).toEqual({
      form: NETWORK_ERROR_MESSAGE,
    })
    expect(toAccountFormErrors(new Error('bug'))).toEqual({
      form: 'Terjadi kesalahan. Silakan coba lagi.',
    })
    expect(toAccountFormErrors(apiError(500, []))).toEqual({
      form: 'Terjadi kesalahan. Silakan coba lagi.',
    })
  })
})
