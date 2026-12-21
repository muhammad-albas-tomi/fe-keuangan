// Kontrak §2.2 sprint1-breakdown (F06). Jangan ubah tanpa mengubah kontrak BE.
export type CategoryKind = 'flexible' | 'fixed'

export type CategoryDto = {
  id: string
  name: string
  kind: CategoryKind
  monthlyLimit: number | null // jatah default (D-11), ≥ 1 atau null
  archivedAt: string | null
  createdAt: string
  updatedAt: string
}
