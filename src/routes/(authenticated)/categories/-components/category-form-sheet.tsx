import { useId, useState } from 'react'
import type { FormEvent } from 'react'

import {
  Button,
  RupiahInput,
  SegmentedControl,
  Sheet,
  TextField,
} from '#/components/ui'
import type { CategoryInput } from '#/lib/categories/api'
import { mapCategoryError } from '#/lib/categories/errors'
import type { CategoryFormErrors } from '#/lib/categories/errors'
import {
  CATEGORY_NAME_MAX_LENGTH,
  buildPatch,
  validateCategoryInput,
} from '#/lib/categories/form'
import { KIND_HELP, KIND_LABEL } from '#/lib/categories/group'
import { useArchiveCategory, useSaveCategory } from '#/lib/categories/queries'
import type { CategoryDto, CategoryKind } from '#/types/api/category'

const KIND_OPTIONS = (['flexible', 'fixed'] as const).map((value) => ({
  value,
  label: KIND_LABEL[value],
}))

export interface CategoryFormSheetProps {
  /** Tanpa `category` = tambah baru. */
  category?: CategoryDto
  onClose: () => void
}

// Dipasang hanya selama terbuka, sehingga isian selalu mulai dari nilai awal.
export function CategoryFormSheet({
  category,
  onClose,
}: CategoryFormSheetProps) {
  const formId = useId()
  const save = useSaveCategory()
  const archive = useArchiveCategory()
  const [name, setName] = useState(category?.name ?? '')
  const [kind, setKind] = useState<CategoryKind>(category?.kind ?? 'flexible')
  const [monthlyLimit, setMonthlyLimit] = useState<number | null>(
    category?.monthlyLimit ?? null,
  )
  const [errors, setErrors] = useState<CategoryFormErrors>({})
  const pending = save.isPending || archive.isPending
  const archived = category?.archivedAt != null

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    const input: CategoryInput = { name: name.trim(), kind, monthlyLimit }
    const invalid = validateCategoryInput(input)

    setErrors(invalid)

    if (Object.keys(invalid).length > 0) return

    try {
      if (category) {
        const patch = buildPatch(category, input)

        if (Object.keys(patch).length > 0) {
          await save.mutateAsync({ id: category.id, input: patch })
        }
      } else {
        await save.mutateAsync({ input })
      }

      onClose()
    } catch (error) {
      setErrors(mapCategoryError(error))
    }
  }

  async function handleToggleArchive(target: CategoryDto) {
    setErrors({})

    try {
      await archive.mutateAsync({ id: target.id, archived: !archived })
      onClose()
    } catch (error) {
      setErrors(mapCategoryError(error))
    }
  }

  return (
    <Sheet
      dismissible={!pending}
      footer={
        <>
          <Button disabled={pending} variant="secondary" onClick={onClose}>
            Batal
          </Button>
          <Button
            form={formId}
            loading={save.isPending}
            loadingText="Menyimpan…"
            disabled={archive.isPending}
            type="submit"
          >
            Simpan
          </Button>
        </>
      }
      open
      title={category ? 'Ubah kategori' : 'Tambah kategori'}
      onClose={onClose}
    >
      <form
        className="flex flex-col gap-4"
        id={formId}
        noValidate
        onSubmit={handleSubmit}
      >
        <TextField
          autoComplete="off"
          error={errors.name}
          label="Nama"
          maxLength={CATEGORY_NAME_MAX_LENGTH}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <div className="flex flex-col gap-1">
          <SegmentedControl
            label="Jenis"
            options={KIND_OPTIONS}
            value={kind}
            onChange={setKind}
          />
          <p className="text-xs text-slate-500">{KIND_HELP[kind]}</p>
        </div>
        <RupiahInput
          error={errors.monthlyLimit}
          hint="Total jatah dibandingkan dengan dana fleksibel setelah anggaran diisi."
          label="Jatah bulanan (opsional)"
          placeholder="0"
          value={monthlyLimit}
          onValueChange={setMonthlyLimit}
        />
        {errors.form ? (
          <p className="text-sm text-red-600" role="alert">
            {errors.form}
          </p>
        ) : null}
      </form>
      {category ? (
        <div className="flex flex-col gap-1 border-t border-slate-100 pt-3">
          <Button
            className="-ml-3 self-start"
            disabled={save.isPending}
            loading={archive.isPending}
            variant="ghost"
            onClick={() => void handleToggleArchive(category)}
          >
            {archived ? 'Buka arsip' : 'Arsipkan kategori'}
          </Button>
          <p className="text-xs text-slate-500">
            Kategori yang diarsipkan disembunyikan dari daftar dan bisa dibuka
            lagi kapan saja.
          </p>
        </div>
      ) : null}
    </Sheet>
  )
}
