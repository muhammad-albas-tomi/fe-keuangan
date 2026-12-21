import { createContext, useContext } from 'react'

import type {
  EntityType,
  FilterValue,
  ParamValueType,
  ParamsType,
} from '#/types/core/entity'
import type { PaginatedResponseType } from '#/types/core/response'

export interface DataTableSelectionState<T> {
  rowSelection: Record<string, boolean>
  selectedRows: T[]
  isAllPageRowsSelected: boolean
  isSomePageRowsSelected: boolean
}

export interface DataTableContextProps<T extends EntityType = EntityType> {
  context: string
  params: ParamsType
  updateParam: (key: string, value: FilterValue) => void
  data: T[]
  meta?: PaginatedResponseType<T>['meta']
  isPending: boolean
  isFetching: boolean
  isError: boolean
  error: unknown
}

export const DataTableContext = createContext<DataTableContextProps | null>(
  null,
)

export function useDataTableContext<
  T extends EntityType = EntityType,
>(): DataTableContextProps<T> {
  const context = useContext(DataTableContext)

  if (!context) {
    throw new Error(
      'useDataTableContext must be used within a DataTableProvider',
    )
  }

  return context as DataTableContextProps<T>
}

export type { ParamValueType }
