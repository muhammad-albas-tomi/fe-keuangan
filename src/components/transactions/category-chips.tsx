import { ChoiceChip, ChoiceGroup } from '#/components/ui/choice-chip'
import { noticeClass } from '#/components/ui/cx'
import type { CategoryDto } from '#/types/api/category'

import { orderCategories } from './transaction-values'

export interface CategoryChipsProps {
  categories: ReadonlyArray<CategoryDto>
  /** `id` kategori terpilih, atau `null` bila belum memilih. */
  value: string | null
  onChange: (categoryId: string) => void
  /** Kategori terakhir dipakai; ditaruh paling depan, tidak dipilih otomatis. */
  lastUsedId?: string | null
  error?: string
  disabled?: boolean
  label?: string
  /**
   * Kategori yang jatah amplopnya sudah habis (F06-4): chip-nya diberi
   * penanda "Jatah habis" tetapi tetap bisa dipilih.
   */
  exhaustedCategoryIds?: ReadonlySet<string>
}

/**
 * Chip kategori pengeluaran. Kategori fleksibel di atas (yang terakhir
 * dipakai paling depan), tagihan tetap di bawah dengan penanda sendiri.
 */
export function CategoryChips({
  categories,
  value,
  onChange,
  lastUsedId,
  error,
  disabled = false,
  label = 'Kategori',
  exhaustedCategoryIds,
}: CategoryChipsProps) {
  const { primary, fixed } = orderCategories(categories, lastUsedId, value)

  if (primary.length === 0 && fixed.length === 0) {
    return (
      <p className={noticeClass} role="status">
        Belum ada kategori. Tambah kategori dulu di menu Kategori.
      </p>
    )
  }

  return (
    <ChoiceGroup error={error} label={label}>
      {(name) => {
        const chip = (category: CategoryDto) => (
          <ChoiceChip
            checked={category.id === value}
            disabled={disabled}
            key={category.id}
            name={name}
            value={category.id}
            onSelect={onChange}
          >
            {category.name}
            {exhaustedCategoryIds?.has(category.id) ? (
              <>
                {' '}
                <span className="rounded-full bg-warn-soft px-2 py-0.5 text-xs font-medium text-warn-ink">
                  Jatah habis
                </span>
              </>
            ) : null}
          </ChoiceChip>
        )

        return (
          <>
            {primary.map(chip)}
            {fixed.length > 0 ? (
              <>
                <span className="basis-full pt-1 text-xs text-ink-muted">
                  Tagihan tetap
                </span>
                {fixed.map(chip)}
              </>
            ) : null}
          </>
        )
      }}
    </ChoiceGroup>
  )
}
