import { api } from '#/lib/axios'
import { getAll, replaceAll } from '#/lib/db/stores'
import { ApiError } from '#/lib/errors/api-error'
import type { CategoryDto, CategoryKind } from '#/types/api/category'
import type { ListResponse, Response } from '#/types/response'

export type CategoryInput = {
  name: string
  kind: CategoryKind
  /** Jatah default per bulan (rupiah, ≥ 1) atau `null` bila belum diatur. */
  monthlyLimit: number | null
}

export type CategoriesSnapshot = {
  categories: CategoryDto[]
  /** `cache`: API tidak terjangkau, data dibaca dari IndexedDB (baca-saja). */
  source: 'server' | 'cache'
}

/**
 * Mengambil semua kategori (aktif dan diarsipkan) sekali jalan; penyaringan
 * "diarsipkan" dilakukan di klien agar tetap bekerja offline. Hasil menimpa
 * store `categories`. Bila gagal karena jaringan, isi store dipakai (A-11);
 * store kosong berarti belum pernah berhasil dimuat, jadi error diteruskan.
 */
export async function loadCategories(): Promise<CategoriesSnapshot> {
  try {
    const response = await api.get<ListResponse<CategoryDto>>('/categories', {
      params: { status: 'all', isPaginate: false },
    })
    const categories = response.data.data

    await replaceAll('categories', categories)

    return { categories, source: 'server' }
  } catch (error) {
    if (!(error instanceof ApiError) || !error.isNetworkError()) throw error

    const cached = await getAll('categories')

    if (cached.length === 0) throw error

    return { categories: cached, source: 'cache' }
  }
}

export async function createCategory(input: CategoryInput) {
  const response = await api.post<Response<CategoryDto>>('/categories', input)

  return response.data.data
}

export async function updateCategory(
  id: string,
  input: Partial<CategoryInput>,
) {
  const response = await api.patch<Response<CategoryDto>>(
    `/categories/${id}`,
    input,
  )

  return response.data.data
}

export async function setCategoryArchived(id: string, archived: boolean) {
  const response = await api.patch<Response<CategoryDto>>(`/categories/${id}`, {
    archived,
  })

  return response.data.data
}
