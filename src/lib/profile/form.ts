import { NETWORK_ERROR_MESSAGE } from '#/lib/auth'
import type { ApiError } from '#/lib/errors/api-error'
import { getMessageByCode } from '#/lib/errors/map'
import type { UserDto } from '#/types/api/user'

import type { UpdateProfileInput } from './api'

// Aturan validasi §2.4 sprint1-breakdown.
export const NAME_MAX_LENGTH = 100
export const USERNAME_PATTERN = /^[a-z0-9_.]{3,30}$/
export const PERIOD_START_DAYS = Array.from({ length: 31 }, (_, i) => i + 1)

/** Nilai mentah isian; `periodStartDay` string karena berasal dari `<select>`. */
export type ProfileFormValues = {
  name: string
  username: string
  timezone: string
  periodStartDay: string
}

export type ProfileField = keyof ProfileFormValues

export type ProfileFormErrors = Partial<Record<ProfileField, string>>

const PROFILE_FIELDS: ReadonlyArray<ProfileField> = [
  'name',
  'username',
  'timezone',
  'periodStartDay',
]

/**
 * Zona waktu pilihan pengguna: zona tertunda bila ada, selain itu zona
 * efektif (D-06). Memilih zona efektif saat ada pending = membatalkan pending.
 */
export function chosenTimezone(user: UserDto): string {
  return user.pendingTimezone?.timezone ?? user.timezone
}

export function toFormValues(user: UserDto): ProfileFormValues {
  return {
    name: user.name,
    username: user.username,
    timezone: chosenTimezone(user),
    periodStartDay: String(user.periodStartDay),
  }
}

/** Sama dengan normalisasi BE: trim lalu huruf kecil. */
export function normalizeUsername(value: string) {
  return value.trim().toLowerCase()
}

export function validateProfile(values: ProfileFormValues): ProfileFormErrors {
  const errors: ProfileFormErrors = {}
  const name = values.name.trim()
  const day = Number(values.periodStartDay)

  if (name.length === 0) {
    errors.name = 'Nama wajib diisi.'
  } else if (name.length > NAME_MAX_LENGTH) {
    errors.name = `Nama maksimal ${NAME_MAX_LENGTH} karakter.`
  }

  if (normalizeUsername(values.username).length === 0) {
    errors.username = 'Username wajib diisi.'
  } else if (!USERNAME_PATTERN.test(normalizeUsername(values.username))) {
    errors.username =
      'Username 3–30 karakter: huruf kecil, angka, titik, atau garis bawah.'
  }

  if (values.timezone === '') {
    errors.timezone = 'Pilih zona waktu.'
  }

  if (!Number.isInteger(day) || day < 1 || day > 31) {
    errors.periodStartDay = 'Pilih tanggal 1–31.'
  }

  return errors
}

/** Field yang berbeda dari `user`, sudah dinormalisasi. Kosong bila tidak ada perubahan. */
export function diffProfile(
  user: UserDto,
  values: ProfileFormValues,
): UpdateProfileInput {
  const next: Required<UpdateProfileInput> = {
    name: values.name.trim(),
    username: normalizeUsername(values.username),
    timezone: values.timezone,
    periodStartDay: Number(values.periodStartDay),
  }
  const current: Required<UpdateProfileInput> = {
    name: user.name,
    username: user.username,
    timezone: chosenTimezone(user),
    periodStartDay: user.periodStartDay,
  }
  const changes: UpdateProfileInput = {}

  for (const field of PROFILE_FIELDS) {
    if (next[field] !== current[field])
      Object.assign(changes, { [field]: next[field] })
  }

  return changes
}

/**
 * Memetakan error `PATCH /me` ke isian: error ber-`attr` (atau `usernameTaken`)
 * tampil di field-nya, sisanya sebagai pesan umum formulir.
 */
export function mapProfileError(error: ApiError): {
  fields: ProfileFormErrors
  general: string | null
} {
  if (error.isNetworkError()) {
    return { fields: {}, general: NETWORK_ERROR_MESSAGE }
  }

  const fields: ProfileFormErrors = {}
  const general: Array<string> = []

  for (const item of error.errors) {
    const message = getMessageByCode(item.code, item.detail ?? undefined)
    const field =
      item.code === 'usernameTaken'
        ? 'username'
        : PROFILE_FIELDS.find((candidate) => candidate === item.attr)

    if (field) {
      fields[field] ??= message
    } else {
      general.push(message)
    }
  }

  return { fields, general: general.length > 0 ? general.join(' ') : null }
}
