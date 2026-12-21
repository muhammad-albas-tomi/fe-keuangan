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

export type ErrorResponse = {
  type: string
  errors: Array<{
    attr: string | null
    detail: string | null
    code: string | null
  }>
  // Opsional: cabang 400 LazyNest tidak mengirimnya (§2.1).
  path?: string
  timestamp: string
}
