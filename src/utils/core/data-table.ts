import type { ParamsType } from '#/types/core/entity'

export const defaultParams: ParamsType = {
  page: 1,
  limit: 10,
  orderBy: 'id:DESC',
  search: '',
}

export const defaultLimitOptions = [5, 10, 20, 50, 100]
