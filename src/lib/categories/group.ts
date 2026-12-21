import type { CategoryDto, CategoryKind } from '#/types/api/category'

export type CategoryGroups = Record<CategoryKind, CategoryDto[]>

export const KIND_LABEL: Record<CategoryKind, string> = {
  flexible: 'Fleksibel',
  fixed: 'Tetap',
}

// Kalimat bantu: `kind` menentukan apakah pengeluaran masuk batas harian (BR-2).
export const KIND_HELP: Record<CategoryKind, string> = {
  flexible: 'Pengeluarannya dihitung dalam batas harian.',
  fixed: 'Tagihan rutin; tidak dihitung dalam batas harian.',
}

const collator = new Intl.Collator('id-ID', { sensitivity: 'base' })

/**
 * Memisahkan kategori per `kind`. Yang diarsipkan hanya ikut bila
 * `includeArchived`, dan selalu di bawah yang aktif; sisanya urut nama.
 */
export function groupCategories(
  categories: ReadonlyArray<CategoryDto>,
  includeArchived: boolean,
): CategoryGroups {
  const groups: CategoryGroups = { flexible: [], fixed: [] }

  for (const category of categories) {
    if (category.archivedAt !== null && !includeArchived) continue

    groups[category.kind].push(category)
  }

  for (const list of Object.values(groups)) {
    list.sort(
      (a, b) =>
        Number(a.archivedAt !== null) - Number(b.archivedAt !== null) ||
        collator.compare(a.name, b.name),
    )
  }

  return groups
}

/** Mengganti kategori ber-`id` sama, atau menambahkannya bila belum ada. */
export function upsertCategory(
  categories: ReadonlyArray<CategoryDto>,
  category: CategoryDto,
): CategoryDto[] {
  const exists = categories.some((item) => item.id === category.id)

  return exists
    ? categories.map((item) => (item.id === category.id ? category : item))
    : [...categories, category]
}
