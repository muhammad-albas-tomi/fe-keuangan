import { getMessageByCode } from '#/lib/errors/map'

// Cermin aturan §2.4 kontrak API.
export const USERNAME_PATTERN = /^[a-z0-9_.]{3,30}$/
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export const EMAIL_MAX_LENGTH = 254
export const USERNAME_MAX_LENGTH = 30
export const NAME_MAX_LENGTH = 100
export const PASSWORD_MIN_LENGTH = 8
export const PASSWORD_MAX_LENGTH = 128

export const USERNAME_HINT =
  '3–30 karakter: huruf kecil, angka, titik, atau garis bawah.'
export const USERNAME_ERROR = `Username tidak valid. ${USERNAME_HINT}`
export const NAME_REQUIRED_ERROR = 'Nama wajib diisi.'
export const PASSWORD_MIN_ERROR = `Kata sandi minimal ${PASSWORD_MIN_LENGTH} karakter.`

export type RegisterField = 'email' | 'username' | 'name' | 'password'
export type RegisterValues = Record<RegisterField, string>
export type RegisterErrors = Partial<Record<RegisterField, string>>

/** Bentuk yang dikirim ke API: email/nama di-trim, username huruf kecil. */
export function normalizeRegisterValues(
  values: RegisterValues,
): RegisterValues {
  return {
    email: values.email.trim(),
    username: values.username.trim().toLowerCase(),
    name: values.name.trim(),
    password: values.password,
  }
}

/** Menerima nilai yang sudah dinormalisasi. */
export function validateRegister(values: RegisterValues): RegisterErrors {
  const errors: RegisterErrors = {}

  if (
    !EMAIL_PATTERN.test(values.email) ||
    values.email.length > EMAIL_MAX_LENGTH
  ) {
    errors.email = getMessageByCode('isEmail')
  }

  if (!USERNAME_PATTERN.test(values.username)) {
    errors.username = USERNAME_ERROR
  }

  if (values.name.length === 0) {
    errors.name = NAME_REQUIRED_ERROR
  } else if (values.name.length > NAME_MAX_LENGTH) {
    errors.name = getMessageByCode('maxLength')
  }

  if (values.password.length < PASSWORD_MIN_LENGTH) {
    errors.password = PASSWORD_MIN_ERROR
  } else if (values.password.length > PASSWORD_MAX_LENGTH) {
    errors.password = getMessageByCode('maxLength')
  }

  return errors
}
