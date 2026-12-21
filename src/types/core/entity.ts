export type EntityType = {
  name?: string | null
  id: number
}

export type FilterValue =
  | string
  | number
  | boolean
  | string[]
  | { from?: string; to?: string }
  | null
  | undefined

export type ParamsType = {
  page?: number
  limit?: number
  orderBy?: string
  orderDirection?: 'ASC' | 'DESC'
  search?: string
  [key: string]: FilterValue | undefined
}

export type ParamValueType = string | number | boolean | undefined
