import { useId } from 'react'
import type { ReactNode } from 'react'

import { Button, Select, TextField } from '#/components/ui'
import { cardClass, cx, noticeClass } from '#/components/ui/cx'
import type { CategoryDto } from '#/types/api/category'
import { formatRupiah } from '#/utils/rupiah'

import {
  FIXED_ITEMS_MAX,
  FIXED_ITEM_NAME_MAX_LENGTH,
  fixedSuggestions,
  newFixedItemDraft,
  sumFixedItems,
  toggleSuggestion,
} from './fixed-items'
import type { FixedItemDraft, FixedItemsErrors } from './fixed-items'
import { NominalField } from './nominal-field'

export interface FixedItemsEditorProps {
  items: ReadonlyArray<FixedItemDraft>
  onChange: (items: FixedItemDraft[]) => void
  /**
   * Kategori pengguna; yang tampil sebagai saran hanya yang bertipe tetap dan
   * aktif (D-23). `undefined` = masih dimuat.
   */
  categories: ReadonlyArray<CategoryDto> | undefined
  /** Kategori gagal dimuat: saran disembunyikan, tambah manual tetap jalan. */
  categoriesFailed?: boolean
  errors?: FixedItemsErrors
  disabled?: boolean
}

const DUE_DAY_OPTIONS = Array.from({ length: 31 }, (_, index) => ({
  value: String(index + 1),
  label: `Tanggal ${index + 1}`,
}))

const checkIcon = (
  <svg
    aria-hidden="true"
    className="size-4"
    fill="none"
    stroke="currentColor"
    strokeLinecap="round"
    strokeLinejoin="round"
    strokeWidth="2"
    viewBox="0 0 24 24"
  >
    <path d="m5 12 5 5 9-10" />
  </svg>
)

/** Daftar tagihan tetap dengan saran kategori (F02-1, F02-2). Presentasional. */
export function FixedItemsEditor({
  items,
  onChange,
  categories,
  categoriesFailed = false,
  errors,
  disabled = false,
}: FixedItemsEditorProps) {
  const totalId = useId()
  const suggestions = categories ? fixedSuggestions(categories) : undefined
  const selectedIds = new Set(items.map((item) => item.categoryId))
  const full = items.length >= FIXED_ITEMS_MAX

  function patch(key: string, change: Partial<FixedItemDraft>) {
    onChange(
      items.map((item) => (item.key === key ? { ...item, ...change } : item)),
    )
  }

  return (
    <div className="flex flex-col gap-6">
      <SuggestionList
        categoriesFailed={categoriesFailed}
        disabled={disabled}
        selectedIds={selectedIds}
        suggestions={suggestions}
        onToggle={(category) => onChange(toggleSuggestion(items, category))}
      />

      {items.length === 0 ? (
        <p className="rounded-control bg-surface-muted px-4 py-3 text-sm text-ink-muted">
          Belum ada tagihan. Pilih saran di atas atau tambah sendiri. Tidak
          punya tagihan rutin? Lewati saja.
        </p>
      ) : (
        <ul aria-label="Daftar tagihan" className={cx(cardClass, 'px-5')}>
          {items.map((item, index) => {
            const itemErrors = errors?.byKey?.[item.key]

            return (
              <li
                className="flex flex-col gap-3 border-b border-line py-5 last:border-b-0"
                key={item.key}
              >
                <TextField
                  autoComplete="off"
                  disabled={disabled}
                  error={itemErrors?.name}
                  label={`Nama tagihan ${index + 1}`}
                  maxLength={FIXED_ITEM_NAME_MAX_LENGTH}
                  placeholder="Mis. Sewa kos"
                  value={item.name}
                  onChange={(event) =>
                    patch(item.key, { name: event.target.value })
                  }
                />
                <div className="grid grid-cols-2 items-start gap-3">
                  <NominalField
                    disabled={disabled}
                    error={itemErrors?.amount}
                    label={`Nominal ${index + 1}`}
                    placeholder="0"
                    value={item.amount}
                    onValueChange={(amount) => patch(item.key, { amount })}
                  />
                  <Select
                    disabled={disabled}
                    error={itemErrors?.dueDay}
                    label={`Jatuh tempo ${index + 1}`}
                    options={DUE_DAY_OPTIONS}
                    placeholder="Opsional"
                    value={item.dueDay === null ? '' : String(item.dueDay)}
                    onChange={(event) =>
                      patch(item.key, {
                        dueDay:
                          event.target.value === ''
                            ? null
                            : Number(event.target.value),
                      })
                    }
                  />
                </div>
                <Button
                  aria-label={`Hapus tagihan ${index + 1}${item.name.trim() ? `: ${item.name.trim()}` : ''}`}
                  className="self-end"
                  disabled={disabled}
                  variant="ghost"
                  onClick={() =>
                    onChange(items.filter(({ key }) => key !== item.key))
                  }
                >
                  Hapus
                </Button>
              </li>
            )
          })}
        </ul>
      )}

      {errors?.form ? (
        <p className="text-sm text-danger" role="alert">
          {errors.form}
        </p>
      ) : null}

      <Button
        disabled={disabled || full}
        variant="outline"
        onClick={() => onChange([...items, newFixedItemDraft()])}
      >
        Tambah tagihan lain
      </Button>
      {full ? (
        <p className={noticeClass}>
          Sudah mencapai {FIXED_ITEMS_MAX} tagihan, batas maksimal.
        </p>
      ) : null}

      <p className="flex items-baseline justify-between gap-3 border-t border-line pt-4">
        <span className="text-sm text-ink-muted" id={totalId}>
          Total tagihan per bulan
        </span>
        <output
          aria-labelledby={totalId}
          className="text-xl font-light text-ink tabular-nums"
        >
          {formatRupiah(sumFixedItems(items))}
        </output>
      </p>
    </div>
  )
}

interface SuggestionListProps {
  suggestions: ReadonlyArray<CategoryDto> | undefined
  categoriesFailed: boolean
  selectedIds: ReadonlySet<string | null>
  disabled: boolean
  onToggle: (category: CategoryDto) => void
}

function SuggestionList({
  suggestions,
  categoriesFailed,
  selectedIds,
  disabled,
  onToggle,
}: SuggestionListProps) {
  let body: ReactNode

  if (categoriesFailed) {
    body = (
      <p className="text-sm text-ink-muted">
        Saran belum bisa dimuat. Kamu tetap bisa menambah tagihan sendiri.
      </p>
    )
  } else if (suggestions === undefined) {
    body = (
      <div
        aria-busy="true"
        aria-label="Memuat saran tagihan"
        className="flex flex-wrap gap-2"
        role="status"
      >
        {[0, 1, 2].map((index) => (
          <span
            className="h-11 w-24 animate-pulse rounded-full bg-surface-muted"
            key={index}
          />
        ))}
      </div>
    )
  } else if (suggestions.length === 0) {
    body = (
      <p className="text-sm text-ink-muted">
        Belum ada kategori tetap. Tambahkan tagihan sendiri di bawah.
      </p>
    )
  } else {
    body = (
      <div className="flex flex-wrap gap-2">
        {suggestions.map((category) => (
          <label
            className={cx(
              'inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full border border-line-strong px-4 text-sm font-medium text-ink transition-colors',
              'has-checked:border-accent has-checked:bg-accent has-checked:text-accent-ink',
              'has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand',
              'has-disabled:cursor-not-allowed has-disabled:opacity-50',
            )}
            key={category.id}
          >
            <input
              checked={selectedIds.has(category.id)}
              className="peer sr-only"
              disabled={disabled}
              type="checkbox"
              onChange={() => onToggle(category)}
            />
            <span className="hidden peer-checked:inline">{checkIcon}</span>
            {category.name}
          </label>
        ))}
      </div>
    )
  }

  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-sm font-medium text-ink">
        Saran tagihan
      </legend>
      {body}
    </fieldset>
  )
}
