import { createFileRoute } from '@tanstack/react-router'
import { useState } from 'react'

import { Button, EmptyState } from '#/components/ui'
import { focusRing, noticeClass, pageTitleClass } from '#/components/ui/cx'
import { mapCategoryError } from '#/lib/categories/errors'
import { groupCategories } from '#/lib/categories/group'
import { useCategories } from '#/lib/categories/queries'

import { CategoryFormSheet } from './-components/category-form-sheet'
import { CategorySection } from './-components/category-section'

export const Route = createFileRoute('/(authenticated)/categories/')({
  component: CategoriesPage,
})

// `new`: sheet tambah. Objek: kategori yang sedang diubah.
type Editor = null | 'new' | { id: string }

function CategoriesPage() {
  const { data, error, isPending, isError, refetch, readOnly } = useCategories()
  const [showArchived, setShowArchived] = useState(false)
  const [editor, setEditor] = useState<Editor>(null)

  const categories = data?.categories
  // Diturunkan dari data terbaru agar sheet tidak menampilkan salinan usang.
  const editing =
    editor && editor !== 'new'
      ? categories?.find((category) => category.id === editor.id)
      : undefined
  const sheetOpen = editor === 'new' || editing !== undefined

  if (isPending) {
    return (
      <p className="py-10 text-center text-sm text-ink-muted" role="status">
        Memuat kategori…
      </p>
    )
  }

  if (isError || !categories) {
    return (
      <EmptyState
        action={<Button onClick={() => void refetch()}>Coba lagi</Button>}
        description={mapCategoryError(error).form}
        title="Kategori tidak bisa dimuat"
      />
    )
  }

  const groups = groupCategories(categories, showArchived)

  return (
    <div className="flex flex-1 flex-col gap-6">
      <header className="flex items-center justify-between gap-3">
        <h1 className={pageTitleClass}>Kategori</h1>
        <Button disabled={readOnly} onClick={() => setEditor('new')}>
          Tambah
        </Button>
      </header>

      {readOnly ? (
        <p className={noticeClass} role="status">
          Mode baca-saja. Kategori baru atau perubahan bisa disimpan setelah
          kembali online.
        </p>
      ) : null}

      {categories.length === 0 ? (
        <EmptyState
          action={
            <Button disabled={readOnly} onClick={() => setEditor('new')}>
              Tambah kategori
            </Button>
          }
          description="Kategori mengelompokkan pengeluaran. Tambahkan yang pertama."
          title="Belum ada kategori"
        />
      ) : (
        <>
          <label className="flex min-h-11 items-center gap-3 text-sm text-ink">
            <input
              checked={showArchived}
              className={`size-5 accent-brand ${focusRing}`}
              type="checkbox"
              onChange={(event) => setShowArchived(event.target.checked)}
            />
            Tampilkan yang diarsipkan
          </label>
          <CategorySection
            categories={groups.flexible}
            kind="flexible"
            onSelect={
              readOnly
                ? undefined
                : (category) => setEditor({ id: category.id })
            }
          />
          <CategorySection
            categories={groups.fixed}
            kind="fixed"
            onSelect={
              readOnly
                ? undefined
                : (category) => setEditor({ id: category.id })
            }
          />
        </>
      )}

      {sheetOpen ? (
        <CategoryFormSheet
          category={editing}
          key={editing?.id ?? 'new'}
          onClose={() => setEditor(null)}
        />
      ) : null}
    </div>
  )
}
