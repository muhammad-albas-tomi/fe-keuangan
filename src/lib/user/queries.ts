import { queryOptions, useQuery } from '@tanstack/react-query'
import type { UseQueryResult } from '@tanstack/react-query'

import { api } from '#/lib/axios'
import type { PaginatedResponseType } from '#/types/core/response'
import type { UserResponse } from '#/types/user'

export function useUsers(
  params?: {
    role?: string
    regionId?: number
    isActive?: boolean
    available?: boolean
    page?: number
    limit?: number
    search?: string
  },
  options?: { enabled?: boolean },
): UseQueryResult<PaginatedResponseType<UserResponse>> {
  return useQuery<PaginatedResponseType<UserResponse>>({
    queryKey: [['api', 'users', params]],
    queryFn: async ({ signal }) => {
      const searchParams = new URLSearchParams()

      if (params?.role) searchParams.append('role', params.role)
      if (params?.regionId)
        searchParams.append('regionId', String(params.regionId))
      if (params?.isActive !== undefined)
        searchParams.append('isActive', String(params.isActive))
      if (params?.available !== undefined)
        searchParams.append('available', String(params.available))
      if (params?.page) searchParams.append('page', String(params.page))
      if (params?.limit) searchParams.append('limit', String(params.limit))
      if (params?.search) searchParams.append('search', params.search)

      const response = await api.get<PaginatedResponseType<UserResponse>>(
        `/users${searchParams.toString() ? `?${searchParams.toString()}` : ''}`,
        { signal },
      )

      return response.data
    },
    enabled: options?.enabled ?? true,
    staleTime: 2 * 60 * 1000,
  })
}

export const userQueries = {
  list: (params?: {
    role?: string
    page?: number
    limit?: number
    search?: string
  }) => ({
    queryKey: [['api', 'users', params]],
  }),

  detail: (id: number | undefined) =>
    queryOptions({
      queryKey: [['api', 'users', id]],
      enabled: !!id,
    }),
}
