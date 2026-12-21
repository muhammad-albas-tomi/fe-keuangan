import { ListItem } from '#/components/ui'
import { KIND_HELP, KIND_LABEL } from '#/lib/categories/group'
import { formatRupiah } from '#/utils/rupiah'
import type { CategoryDto, CategoryKind } from '#/types/api/category'

export interface CategorySectionProps {
  kind: CategoryKind
  categories: ReadonlyArray<CategoryDto>
  /** Tanpa ini baris tidak bisa diketuk (mode baca-saja). */
  onSelect?: (category: CategoryDto) => void
}

export function CategorySection({
  kind,
  categories,
  onSelect,
}: CategorySectionProps) {
  const headingId = `categories-${kind}`

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-1">
      <h2 className="text-base font-semibold text-slate-900" id={headingId}>
        {KIND_LABEL[kind]}
      </h2>
      <p className="text-sm text-slate-500">{KIND_HELP[kind]}</p>
      {categories.length === 0 ? (
        <p className="py-3 text-sm text-slate-500">
          Belum ada kategori {KIND_LABEL[kind].toLowerCase()}.
        </p>
      ) : (
        <ul className="-mx-4 mt-2 border-y border-slate-100">
          {categories.map((category) => {
            const archived = category.archivedAt !== null

            return (
              <ListItem
                className={archived ? 'opacity-75' : undefined}
                key={category.id}
                subtitle={
                  archived
                    ? 'Diarsipkan'
                    : category.monthlyLimit !== null
                      ? 'Jatah per bulan'
                      : undefined
                }
                title={category.name}
                trailing={
                  category.monthlyLimit !== null
                    ? formatRupiah(category.monthlyLimit)
                    : undefined
                }
                onClick={onSelect && (() => onSelect(category))}
              />
            )
          })}
        </ul>
      )}
    </section>
  )
}
