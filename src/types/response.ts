export type Response<TData> = {
  data: TData
}

export type DefaultMeta = {
  page: number
  totalPage: number
  totalData: number
}

export type ListResponse<TData, TMeta = DefaultMeta> = Response<TData[]> & {
  meta: TMeta
}

/** Data terstruktur pendamping item error, mis. `{ maxRealistic: 5000000 }`. */
export type ErrorMeta = Record<string, number | string>

export type ErrorItem = {
  attr: string | null
  detail: string | null
  code: string | null
  // Hanya ada bila error membawanya. Pakai ini, jangan mem-parse `detail`.
  meta?: ErrorMeta
}

export type ErrorResponse = {
  type: string
  errors: ErrorItem[]
  // Opsional: cabang 400 LazyNest tidak mengirimnya (§2.1).
  path?: string
  timestamp: string
}
