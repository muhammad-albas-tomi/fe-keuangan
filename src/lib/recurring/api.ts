import { api } from '#/lib/axios'
import { RECURRING_LIST_KEY } from '#/lib/db/schema'
import { kvGet, kvSet } from '#/lib/db/stores'
import { ApiError } from '#/lib/errors/api-error'
import type {
  RecurringListParams,
  RecurringRuleDto,
  RecurringRuleInput,
  RecurringRuleUpdateInput,
  RecurringUpcomingDto,
  RecurringUpcomingParams,
} from '#/types/api/recurring'
import type { DefaultMeta, ListResponse, Response } from '#/types/response'

export type RecurringRulesSnapshot = {
  rules: RecurringRuleDto[]
  meta: DefaultMeta
  /** `cache`: API tidak terjangkau, data dari IndexedDB (baca-saja, A-S3-4). */
  source: 'server' | 'cache'
}

/**
 * Parameter yang selalu dikirim. Aturan maksimal 50 (A-S3-5), jadi bawaannya
 * daftar lengkap tanpa paginasi; urutan dikirim eksplisit agar hasil offline
 * (diurutkan di klien) sama dengan hasil server.
 */
export const DEFAULT_RECURRING_LIST_PARAMS = {
  status: 'all',
  isPaginate: false,
  orderBy: 'createdAt:DESC',
} as const satisfies RecurringListParams

// Bawaan paginasi BE (`QueryParameterDto`) bila `isPaginate: true`.
const DEFAULT_PAGE = 1
const DEFAULT_LIMIT = 10

type ResolvedListParams = RecurringListParams &
  Required<Pick<RecurringListParams, 'status' | 'isPaginate' | 'orderBy'>>

export function resolveRecurringListParams(
  params: RecurringListParams = {},
): ResolvedListParams {
  return { ...DEFAULT_RECURRING_LIST_PARAMS, ...params }
}

/** Urutan nilai `null` mengikuti PostgreSQL: terakhir untuk ASC, pertama untuk DESC. */
function compareRules(orderBy: ResolvedListParams['orderBy']) {
  const [field, direction] = orderBy.split(':') as [
    'createdAt' | 'name' | 'nextRunOn',
    'ASC' | 'DESC',
  ]
  const sign = direction === 'ASC' ? 1 : -1

  return (a: RecurringRuleDto, b: RecurringRuleDto) => {
    const left = a[field]
    const right = b[field]

    if (left === right) return 0
    if (left === null) return sign
    if (right === null) return -sign

    return sign * left.localeCompare(right)
  }
}

/** Menurunkan satu halaman dari daftar lengkap di cache, meniru `GET /recurring`. */
function selectCached(
  rules: RecurringRuleDto[],
  params: ResolvedListParams,
): RecurringRulesSnapshot {
  const filtered = rules
    .filter(
      (rule) =>
        params.status === 'all' ||
        (params.status === 'paused') === (rule.pausedAt !== null),
    )
    .sort(compareRules(params.orderBy))

  if (!params.isPaginate) {
    return {
      rules: filtered,
      meta: { page: 1, totalPage: 1, totalData: filtered.length },
      source: 'cache',
    }
  }

  const page = params.page ?? DEFAULT_PAGE
  const limit = params.limit ?? DEFAULT_LIMIT

  return {
    rules: filtered.slice((page - 1) * limit, page * limit),
    meta: {
      page,
      totalPage: Math.ceil(filtered.length / limit),
      totalData: filtered.length,
    },
    source: 'cache',
  }
}

async function readCache(params: ResolvedListParams) {
  const cached = await kvGet<RecurringRuleDto[]>(RECURRING_LIST_KEY)

  return cached === undefined ? undefined : selectCached(cached, params)
}

/**
 * `GET /recurring` (#24). Online: dari server; daftar lengkap ditulis ke kv
 * `recurring.list`. Offline: dibaca dari kv tanpa request. Gagal karena
 * jaringan: kv dipakai. Kunci yang belum pernah ditulis berarti belum pernah
 * berhasil dimuat, jadi error jaringan diteruskan.
 */
export async function loadRecurringRules(
  params: RecurringListParams = {},
): Promise<RecurringRulesSnapshot> {
  const resolved = resolveRecurringListParams(params)

  if (!navigator.onLine) {
    const cached = await readCache(resolved)

    if (cached) return cached
  }

  try {
    const response = await api.get<ListResponse<RecurringRuleDto>>(
      '/recurring',
      { params: resolved },
    )
    const { data: rules, meta } = response.data

    // Hanya daftar lengkap yang menimpa cache; status/halaman lain diturunkan
    // dari situ saat offline.
    if (resolved.status === 'all' && !resolved.isPaginate) {
      await kvSet(RECURRING_LIST_KEY, rules)
    }

    return { rules, meta, source: 'server' }
  } catch (error) {
    if (!(error instanceof ApiError) || !error.isNetworkError()) throw error

    const cached = await readCache(resolved)

    if (!cached) throw error

    return cached
  }
}

/** Mengganti (atau menambah) satu aturan di cache kv, bila cache sudah ada. */
export async function cacheRecurringRule(rule: RecurringRuleDto) {
  const cached = await kvGet<RecurringRuleDto[]>(RECURRING_LIST_KEY)

  if (cached === undefined) return

  await kvSet(
    RECURRING_LIST_KEY,
    cached.some((item) => item.id === rule.id)
      ? cached.map((item) => (item.id === rule.id ? rule : item))
      : [...cached, rule],
  )
}

/** Menghapus satu aturan dari cache kv, bila cache sudah ada. */
export async function uncacheRecurringRule(id: string) {
  const cached = await kvGet<RecurringRuleDto[]>(RECURRING_LIST_KEY)

  if (cached === undefined) return

  await kvSet(
    RECURRING_LIST_KEY,
    cached.filter((rule) => rule.id !== id),
  )
}

/** `POST /recurring` (#25). */
export async function createRecurringRule(input: RecurringRuleInput) {
  const response = await api.post<Response<RecurringRuleDto>>(
    '/recurring',
    input,
  )

  return response.data.data
}

/** `PATCH /recurring/:id` (#26), termasuk `paused`. Hanya berlaku ke depan. */
export async function updateRecurringRule(
  id: string,
  input: RecurringRuleUpdateInput,
) {
  const response = await api.patch<Response<RecurringRuleDto>>(
    `/recurring/${id}`,
    input,
  )

  return response.data.data
}

/** `DELETE /recurring/:id` (#27): 204; transaksi yang sudah dibuat tetap ada. */
export async function deleteRecurringRule(id: string) {
  await api.delete(`/recurring/${id}`)
}

/** `GET /recurring/upcoming?days=` (#28): satu butir per aturan aktif. */
export async function fetchUpcomingRecurring(
  params: RecurringUpcomingParams = {},
) {
  const response = await api.get<Response<RecurringUpcomingDto[]>>(
    '/recurring/upcoming',
    { params },
  )

  return response.data.data
}
