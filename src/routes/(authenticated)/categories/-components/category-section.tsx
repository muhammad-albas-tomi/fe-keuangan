import { ListGroup, ListItem, StatusBadge } from '#/components/ui'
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
    <section aria-labelledby={headingId} className="flex flex-col gap-1.5">
      <h2
        className="text-lg font-normal tracking-tight text-ink"
        id={headingId}
      >
        {KIND_LABEL[kind]}
      </h2>
      <p className="text-sm text-ink-muted">{KIND_HELP[kind]}</p>
      {categories.length === 0 ? (
        <p className="py-3 text-sm text-ink-muted">
          Belum ada kategori {KIND_LABEL[kind].toLowerCase()}.
        </p>
      ) : (
        <ListGroup className="mt-2">
          {categories.map((category) => {
            const archived = category.archivedAt !== null

            return (
              <ListItem
                className={archived ? 'opacity-75' : undefined}
                key={category.id}
                subtitle={
                  archived ? (
                    <StatusBadge>Diarsipkan</StatusBadge>
                  ) : category.monthlyLimit !== null ? (
                    'Jatah default periode berikutnya'
                  ) : undefined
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
        </ListGroup>
      )}
    </section>
  )
}
