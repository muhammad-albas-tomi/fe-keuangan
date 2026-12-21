import type { PropsWithChildren } from 'react'
import { useEffect, useMemo, useRef, useState } from 'react'

import type { EntityType, FilterValue, ParamsType } from '#/types/core/entity'
import { defaultParams } from '#/utils/core/data-table'

import { useDataTableContext, DataTableContext } from './context'
import { useFetchPaginatedData } from '../hooks'

export interface DataTableProviderProps extends PropsWithChildren {
  context: string
  params?: Partial<ParamsType>
  defaultLimit?: number
  onPageChange?: (page: number, limit: number) => void
  onSearchChange?: (search: string) => void
}

export function DataTableProvider<T extends EntityType = EntityType>({
  children,
  context,
  params: externalParams,
  defaultLimit,
  onPageChange,
  onSearchChange,
}: DataTableProviderProps) {
  const initialInternalParams = {
    ...defaultParams,
    ...externalParams,
    ...(defaultLimit ? { limit: defaultLimit } : {}),
  }

  const [internalParams, setInternalParams] = useState<ParamsType>(
    initialInternalParams,
  )

  const params = useMemo(() => {
    return {
      ...internalParams,
      ...externalParams,
    }
  }, [internalParams, externalParams])

  const updateParam = (key: string, value: FilterValue) => {
    setInternalParams((prev) => {
      const updated = { ...prev, [key]: value }

      // Perubahan search/filter/limit (selain 'page') mengembalikan
      // tabel ke halaman 1, agar tidak nyangkut di halaman di luar
      // rentang hasil yang baru.
      if (key !== 'page') {
        updated.page = 1
      }

      return updated
    })
  }

  const prevParamsRef = useRef(params)

  useEffect(() => {
    if (prevParamsRef.current === params) {
      prevParamsRef.current = params

      return
    }

    if (
      prevParamsRef.current.page !== params.page ||
      prevParamsRef.current.limit !== params.limit
    ) {
      onPageChange?.(Number(params.page), Number(params.limit))

      prevParamsRef.current = params
    }

    if (prevParamsRef.current.search !== params.search) {
      onSearchChange?.(String(params.search))
    }

    prevParamsRef.current = params
    // Hanya properti params individual yang dibutuhkan.
  }, [params.page, params.limit, params.search, onPageChange, onSearchChange])

  const { data, meta, isPending, isFetching, isError, error } =
    useFetchPaginatedData<T>(context, params)

  return (
    <DataTableContext.Provider
      value={{
        context,
        params,
        updateParam,
        data,
        meta,
        isPending,
        isFetching,
        isError,
        error,
      }}
    >
      {children}
    </DataTableContext.Provider>
  )
}

export { useDataTableContext }
