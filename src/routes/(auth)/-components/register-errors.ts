import type { ApiError } from '#/lib/errors/api-error'
import { getMessageByCode } from '#/lib/errors/map'

import { PASSWORD_MIN_ERROR, USERNAME_ERROR } from './validation'
import type { RegisterErrors, RegisterField } from './validation'

const FIELDS: ReadonlyArray<RegisterField> = [
  'email',
  'username',
  'name',
  'password',
]

const LENGTH_CODES = ['isLength', 'minLength', 'maxLength']

function isRegisterField(attr: string | null): attr is RegisterField {
  return FIELDS.some((field) => field === attr)
}

function fieldMessage(
  field: RegisterField,
  code: string | null,
  detail: string | null,
): string {
  if (field === 'username' && (code === 'matches' || code === 'isLength')) {
    return USERNAME_ERROR
  }

  if (field === 'password' && code && LENGTH_CODES.includes(code)) {
    return PASSWORD_MIN_ERROR
  }

  return getMessageByCode(code, detail ?? undefined)
}

export type RegisterFailure = {
  /** Error yang punya `attr` field form (mis. `emailTaken` → `email`). */
  fields: RegisterErrors
  /** Sisanya (429, 5xx, jaringan, `attr` tak dikenal); `undefined` bila tidak ada. */
  form?: string
}

/**
 * Memetakan `ApiError` register ke pesan per field. `message` adalah pesan
 * gabungan dari aksi, dipakai bila kegagalan tidak bisa ditempelkan ke field.
 */
export function mapRegisterFailure(
  error: ApiError,
  message: string,
): RegisterFailure {
  if (error.isNetworkError()) return { fields: {}, form: message }

  const fields: RegisterErrors = {}
  const rest: Array<string> = []

  for (const { attr, code, detail } of error.errors) {
    if (isRegisterField(attr)) {
      fields[attr] ??= fieldMessage(attr, code, detail)
    } else {
      rest.push(getMessageByCode(code, detail ?? undefined))
    }
  }

  return { fields, form: rest.length > 0 ? rest.join(' ') : undefined }
}
