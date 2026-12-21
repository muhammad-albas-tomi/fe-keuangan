import { useQuery } from '@tanstack/react-query'

import { api } from '#/lib/axios'
import type { UserRole } from '#/types/auth'

export type CurrentUser = {
  id: number
  username: string | null
  email: string | null
  fullName: string | null
  role: UserRole | null
  isActive: boolean | null
}

type MeResponse = {
  data: CurrentUser
}

export function useCurrentUser(options?: { enabled?: boolean }) {
  return useQuery<CurrentUser>({
    queryKey: [['api', 'auths/me']],
    queryFn: async ({ signal }) => {
      const response = await api.get<MeResponse>('auths/me', { signal })

      return response.data.data
    },
    enabled: options?.enabled ?? true,
    staleTime: 5 * 60 * 1000,
    retry: false,
  })
}
