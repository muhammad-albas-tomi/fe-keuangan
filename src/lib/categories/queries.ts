import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'

import { useOnlineStatus } from '#/hooks/use-online-status'
import { put } from '#/lib/db/stores'
import type { CategoryDto } from '#/types/api/category'

import {
  createCategory,
  loadCategories,
  setCategoryArchived,
  updateCategory,
} from './api'
import type { CategoriesSnapshot, CategoryInput } from './api'
import { upsertCategory } from './group'

export const categoriesQueryKey: string[] = ['categories']

/**
 * Daftar kategori. `networkMode: 'always'` agar fungsi query tetap jalan saat
 * peramban offline dan jatuh ke cache IndexedDB (baca-saja). `readOnly` benar
 * bila offline atau data berasal dari cache: mutasi harus dinonaktifkan (A-11).
 */
export function useCategories() {
  const online = useOnlineStatus()
  const query = useQuery({
    queryKey: categoriesQueryKey,
    queryFn: loadCategories,
    networkMode: 'always',
    retry: false,
  })
  const { refetch } = query
  const source = query.data?.source

  // Koneksi kembali (atau layar dibuka lagi saat online) sementara yang
  // tampil masih cache: ambil data terbaru.
  useEffect(() => {
    if (online && source === 'cache') void refetch()
  }, [online, source, refetch])

  return { ...query, readOnly: !online || source === 'cache' }
}

type SaveVariables =
  | { id?: undefined; input: CategoryInput }
  | { id: string; input: Partial<CategoryInput> }
type ArchiveVariables = { id: string; archived: boolean }

function useCategoryMutation<TVariables>(
  mutationFn: (variables: TVariables) => Promise<CategoryDto>,
) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn,
    networkMode: 'always',
    // Cache IndexedDB dan cache query diperbarui dari respons server, tanpa
    // mengambil ulang seluruh daftar.
    onSuccess: async (category) => {
      await put('categories', category)
      queryClient.setQueryData<CategoriesSnapshot>(
        categoriesQueryKey,
        (snapshot) =>
          snapshot && {
            ...snapshot,
            categories: upsertCategory(snapshot.categories, category),
          },
      )
    },
  })
}

/** Buat (tanpa `id`) atau ubah (dengan `id`) kategori. */
export function useSaveCategory() {
  return useCategoryMutation((variables: SaveVariables) =>
    variables.id === undefined
      ? createCategory(variables.input)
      : updateCategory(variables.id, variables.input),
  )
}

export function useArchiveCategory() {
  return useCategoryMutation(({ id, archived }: ArchiveVariables) =>
    setCategoryArchived(id, archived),
  )
}
