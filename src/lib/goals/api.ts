import { api } from '#/lib/axios'
import { getAll, replaceAll } from '#/lib/db/stores'
import { ApiError } from '#/lib/errors/api-error'
import type {
  GoalCreateInput,
  GoalDto,
  GoalUpdateInput,
} from '#/types/api/goal'
import type { ListResponse, Response } from '#/types/response'

export type GoalsSnapshot = {
  goals: GoalDto[]
  /** `cache`: API tidak terjangkau, data dibaca dari IndexedDB (baca-saja). */
  source: 'server' | 'cache'
}

/**
 * Mengambil semua target (aktif dan diarsipkan, maksimal 3 aktif) sekali
 * jalan; penyaringan arsip dilakukan di klien agar tetap bekerja offline.
 * Hasil menimpa store `goals`. Bila gagal karena jaringan, isi store dipakai;
 * store kosong berarti belum pernah berhasil dimuat, jadi error diteruskan.
 */
export async function loadGoals(): Promise<GoalsSnapshot> {
  try {
    const response = await api.get<ListResponse<GoalDto>>('/goals', {
      params: { status: 'all', isPaginate: false },
    })
    const goals = response.data.data

    await replaceAll('goals', goals)

    return { goals, source: 'server' }
  } catch (error) {
    if (!(error instanceof ApiError) || !error.isNetworkError()) throw error

    const cached = await getAll('goals')

    if (cached.length === 0) throw error

    return { goals: cached, source: 'cache' }
  }
}

export async function createGoal(input: GoalCreateInput) {
  const response = await api.post<Response<GoalDto>>('/goals', input)

  return response.data.data
}

export async function updateGoal(id: string, input: GoalUpdateInput) {
  const response = await api.patch<Response<GoalDto>>(`/goals/${id}`, input)

  return response.data.data
}

export async function deleteGoal(id: string) {
  await api.delete(`/goals/${id}`)
}
