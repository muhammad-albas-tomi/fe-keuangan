import type { CategoryDto } from '#/types/api/category'

import type { CategoryInput } from './api'

export const CATEGORY_NAME_MAX_LENGTH = 50

export type CategoryFieldErrors = Partial<
  Record<'name' | 'monthlyLimit', string>
>

/** Validasi klien yang sama dengan BE (nama 1–50 setelah trim, jatah ≥ 1). */
export function validateCategoryInput(input: CategoryInput) {
  const errors: CategoryFieldErrors = {}
  const name = input.name.trim()

  if (name.length === 0) {
    errors.name = 'Nama kategori wajib diisi.'
  } else if (name.length > CATEGORY_NAME_MAX_LENGTH) {
    errors.name = `Nama maksimal ${CATEGORY_NAME_MAX_LENGTH} karakter.`
  }

  if (input.monthlyLimit !== null && input.monthlyLimit < 1) {
    errors.monthlyLimit = 'Jatah minimal Rp 1, atau kosongkan.'
  }

  return errors
}

/**
 * Hanya field yang berubah dikirim ke `PATCH`. Hasil kosong berarti tidak ada
 * perubahan, sehingga pemanggil tidak perlu memanggil API.
 */
export function buildPatch(
  category: CategoryDto,
  input: CategoryInput,
): Partial<CategoryInput> {
  const patch: Partial<CategoryInput> = {}
  const name = input.name.trim()

  if (name !== category.name) patch.name = name
  if (input.kind !== category.kind) patch.kind = input.kind
  if (input.monthlyLimit !== category.monthlyLimit) {
    patch.monthlyLimit = input.monthlyLimit
  }

  return patch
}
