import { NETWORK_ERROR_MESSAGE } from '#/lib/auth'
import { ApiError, getMessageByCode } from '#/lib/errors/api-error'
import type { AccountDto, AccountType } from '#/types/api/account'

import type { AccountInput, AccountPatch } from './api'

export const ACCOUNT_NAME_MAX_LENGTH = 50

export type AccountFormValues = {
  name: string
  type: AccountType
  /** `null` selama isian kosong. */
  openingBalance: number | null
  icon: string
}

export type AccountFormField = 'name' | 'type' | 'openingBalance' | 'icon'

/** `form` = kesalahan yang tidak terkait satu field (jaringan, server). */
export type AccountFormErrors = Partial<
  Record<AccountFormField | 'form', string>
>

const FIELDS: ReadonlyArray<AccountFormField> = [
  'name',
  'type',
  'openingBalance',
  'icon',
]

const GENERIC_ERROR = 'Terjadi kesalahan. Silakan coba lagi.'

export function validateAccountForm(
  values: AccountFormValues,
):
  { ok: true; input: AccountInput } | { ok: false; errors: AccountFormErrors } {
  const errors: AccountFormErrors = {}
  const name = values.name.trim()

  if (name === '') {
    errors.name = 'Nama wajib diisi.'
  } else if (name.length > ACCOUNT_NAME_MAX_LENGTH) {
    errors.name = `Nama maksimal ${ACCOUNT_NAME_MAX_LENGTH} karakter.`
  }

  if (values.openingBalance === null) {
    errors.openingBalance = 'Isi saldo awal. Tulis 0 bila belum ada saldo.'
  }

  if (Object.keys(errors).length > 0 || values.openingBalance === null) {
    return { ok: false, errors }
  }

  return {
    ok: true,
    input: {
      name,
      type: values.type,
      openingBalance: values.openingBalance,
      icon: values.icon,
    },
  }
}

/** Field yang berbeda dari akun tersimpan; PATCH hanya mengirim yang berubah. */
export function diffAccount(
  account: AccountDto,
  input: AccountInput,
): AccountPatch {
  const patch: AccountPatch = {}

  if (input.name !== account.name) patch.name = input.name
  if (input.type !== account.type) patch.type = input.type
  if (input.openingBalance !== account.openingBalance) {
    patch.openingBalance = input.openingBalance
  }
  if (input.icon !== account.icon) patch.icon = input.icon

  return patch
}

/**
 * Mengubah error simpan menjadi pesan per field. Error server berfield
 * (`attr`, mis. 409 `accountNameTaken` di `name`) ditempel ke field itu;
 * sisanya menjadi pesan umum form.
 */
export function toAccountFormErrors(error: unknown): AccountFormErrors {
  if (!(error instanceof ApiError)) return { form: GENERIC_ERROR }

  if (error.isNetworkError()) return { form: NETWORK_ERROR_MESSAGE }

  const errors: AccountFormErrors = {}

  for (const { attr, code, detail } of error.errors) {
    const message = getMessageByCode(code, detail ?? GENERIC_ERROR)
    const field = FIELDS.find((candidate) => candidate === attr)

    if (field) {
      errors[field] ??= message
    } else {
      errors.form ??= message
    }
  }

  return Object.keys(errors).length > 0 ? errors : { form: GENERIC_ERROR }
}
