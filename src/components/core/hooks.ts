import { keepPreviousData, useQuery } from '@tanstack/react-query'
import type { UndefinedInitialDataOptions } from '@tanstack/react-query'
import { useMemo } from 'react'

import { defaultQueryFn } from '#/lib/query/default-query-fn'
import type { EntityType, ParamsType } from '#/types/core/entity'
import type { PaginatedResponseType } from '#/types/core/response'

export function useFetchPaginatedData<
  T extends EntityType,
  TData extends PaginatedResponseType<T> = PaginatedResponseType<T>,
>(
  context: string,
  params?: ParamsType,
  options?: Partial<
    UndefinedInitialDataOptions<TData> & {
      withAuth?: boolean
    }
  >,
) {
  const queryKey = [['api', context, params]]

  const {
    data: response,
    isPending,
    isFetching,
    isPlaceholderData,
    isError,
    error,
  } = useQuery<TData>({
    queryKey,
    queryFn: defaultQueryFn as () => Promise<TData>,
    retry: false,
    placeholderData: keepPreviousData,
    ...options,
  })

  const data = useMemo(() => {
    return response ? response.data : []
  }, [response])

  const meta = useMemo(() => {
    return response?.meta
  }, [response])

  return {
    data,
    meta,
    error,
    isPending,
    isFetching,
    isPlaceholderData,
    isError,
  }
}
