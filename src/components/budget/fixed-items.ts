import { formatRupiah } from '#/utils/rupiah'
import type { CategoryDto } from '#/types/api/category'
import type { FixedItemDto, FixedItemInput } from '#/types/api/budget'

export const FIXED_ITEM_NAME_MAX_LENGTH = 50
export const FIXED_ITEMS_MAX = 50

/** Satu baris tagihan di form; `key` hanya untuk React dan error per baris. */
export type FixedItemDraft = {
  key: string
  name: string
  /** `null` selama isian kosong. */
  amount: number | null
  /** Kategori `fixed` asal saran, atau `null` untuk tagihan bebas (A-26). */
  categoryId: string | null
  dueDay: number | null
}

export type FixedItemFieldErrors = Partial<
  Record<'name' | 'amount' | 'dueDay', string>
>

/** `form` = error yang tidak milik satu baris (mis. `attr: fixedItems`). */
export type FixedItemsErrors = {
  form?: string
  byKey?: Record<string, FixedItemFieldErrors>
}

let sequence = 0

export function newFixedItemDraft(
  init: Partial<Omit<FixedItemDraft, 'key'>> = {},
): FixedItemDraft {
  sequence += 1

  return {
    key: `fixed-item-${sequence}`,
    name: '',
    amount: null,
    categoryId: null,
    dueDay: null,
    ...init,
  }
}

export function toFixedItemDrafts(
  items: ReadonlyArray<FixedItemDto>,
): FixedItemDraft[] {
  return items.map((item) =>
    newFixedItemDraft({
      name: item.name,
      amount: item.amount,
      categoryId: item.categoryId,
      dueDay: item.dueDay,
    }),
  )
}

/** Saran tagihan = kategori tetap yang masih aktif (D-23). */
export function fixedSuggestions(
  categories: ReadonlyArray<CategoryDto>,
): CategoryDto[] {
  return categories.filter(
    (category) => category.kind === 'fixed' && category.archivedAt === null,
  )
}

/** Mencentang saran menambah satu baris; mencabutnya membuang barisnya. */
export function toggleSuggestion(
  items: ReadonlyArray<FixedItemDraft>,
  category: Pick<CategoryDto, 'id' | 'name'>,
): FixedItemDraft[] {
  if (items.some((item) => item.categoryId === category.id)) {
    return items.filter((item) => item.categoryId !== category.id)
  }

  return [
    ...items,
    newFixedItemDraft({ name: category.name, categoryId: category.id }),
  ]
}

/** T sementara dari isian yang sudah terisi. */
export function sumFixedItems(items: ReadonlyArray<FixedItemDraft>): number {
  return items.reduce((total, item) => total + (item.amount ?? 0), 0)
}

export function validateFixedItems(
  items: ReadonlyArray<FixedItemDraft>,
):
  | { ok: true; items: FixedItemInput[]; total: number }
  | { ok: false; errors: FixedItemsErrors } {
  const byKey: Record<string, FixedItemFieldErrors> = {}
  const inputs: FixedItemInput[] = []

  for (const item of items) {
    const errors: FixedItemFieldErrors = {}
    const name = item.name.trim()

    if (name === '') {
      errors.name = 'Nama tagihan wajib diisi.'
    } else if (name.length > FIXED_ITEM_NAME_MAX_LENGTH) {
      errors.name = `Nama maksimal ${FIXED_ITEM_NAME_MAX_LENGTH} karakter.`
    }

    if (item.amount === null || item.amount < 1) {
      errors.amount = 'Isi nominal tagihan, minimal Rp 1.'
    }

    if (
      item.dueDay !== null &&
      (!Number.isInteger(item.dueDay) || item.dueDay < 1 || item.dueDay > 31)
    ) {
      errors.dueDay = 'Tanggal jatuh tempo antara 1 dan 31.'
    }

    if (Object.keys(errors).length > 0) {
      byKey[item.key] = errors
    } else if (item.amount !== null) {
      inputs.push({
        name,
        amount: item.amount,
        categoryId: item.categoryId,
        dueDay: item.dueDay,
      })
    }
  }

  if (Object.keys(byKey).length > 0) return { ok: false, errors: { byKey } }

  if (items.length > FIXED_ITEMS_MAX) {
    return {
      ok: false,
      errors: { form: `Maksimal ${FIXED_ITEMS_MAX} tagihan.` },
    }
  }

  const total = sumFixedItems(items)

  if (!Number.isSafeInteger(total)) {
    return {
      ok: false,
      errors: {
        form: `Total tagihan terlalu besar (maksimal ${formatRupiah(Number.MAX_SAFE_INTEGER)}).`,
      },
    }
  }

  return { ok: true, items: inputs, total }
}
