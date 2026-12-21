import { api } from '#/lib/axios'
import { kvGet, kvSet } from '#/lib/db/stores'
import { BUDGET_CURRENT_KEY } from '#/lib/db/schema'
import { ApiError } from '#/lib/errors/api-error'
import type {
  AllocationMoveInput,
  AllocationUpdateInput,
  BudgetDto,
  BudgetUpdateInput,
} from '#/types/api/budget'
import type { Response } from '#/types/response'

export type BudgetSnapshot = {
  /** `null`: pengguna belum pernah punya anggaran (F02-5). */
  budget: BudgetDto | null
  /** `cache`: API tidak terjangkau, data dari IndexedDB (baca-saja, A-14). */
  source: 'server' | 'cache'
}

/** Menyimpan periode berjalan terakhir (atau `null`) ke kv untuk dibaca offline. */
export async function cacheBudget(budget: BudgetDto | null) {
  await kvSet(BUDGET_CURRENT_KEY, budget)
}

/**
 * Mengambil anggaran periode berjalan. Server membuat periode baru secara lazy
 * (menyalin periode terakhir), jadi hasilnya selalu periode yang memuat hari
 * ini. Hasil ditulis ke kv `budget.current`. Bila gagal karena jaringan, isi kv
 * dipakai; kunci yang belum pernah ditulis berarti belum pernah berhasil dimuat,
 * jadi error diteruskan. `null` yang tersimpan (belum ada anggaran) sah.
 */
export async function loadBudget(): Promise<BudgetSnapshot> {
  try {
    const response =
      await api.get<Response<BudgetDto | null>>('/budgets/current')
    const budget = response.data.data

    await cacheBudget(budget)

    return { budget, source: 'server' }
  } catch (error) {
    if (!(error instanceof ApiError) || !error.isNetworkError()) throw error

    const cached = await kvGet<BudgetDto | null>(BUDGET_CURRENT_KEY)

    if (cached === undefined) throw error

    return { budget: cached, source: 'cache' }
  }
}

export async function saveBudget(input: BudgetUpdateInput) {
  const response = await api.put<Response<BudgetDto>>('/budgets/current', input)

  return response.data.data
}

export async function setAllocation(
  categoryId: string,
  input: AllocationUpdateInput,
) {
  const response = await api.put<Response<BudgetDto>>(
    `/budgets/current/allocations/${categoryId}`,
    input,
  )

  return response.data.data
}

export async function moveAllocation(input: AllocationMoveInput) {
  const response = await api.post<Response<BudgetDto>>(
    '/budgets/current/allocations/move',
    input,
  )

  return response.data.data
}
