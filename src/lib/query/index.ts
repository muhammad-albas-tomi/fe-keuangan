import { QueryClient } from '@tanstack/react-query'

import { authStore } from '#/lib/auth/store'

import { defaultQueryFn } from './default-query-fn'

let queryClient: QueryClient | null = null

function makeQueryClient() {
  const client = new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 1000 * 60 * 5,
        refetchOnWindowFocus: false,
        refetchOnMount: false,
        queryFn: defaultQueryFn,
      },
    },
  })

  // Cache berisi data milik pengguna sesi. Kosongkan saat pengguna keluar,
  // sesi berakhir, atau berganti pengguna. `markOffline` mempertahankan user,
  // jadi cache tetap ada selama offline.
  authStore.subscribe((state, previous) => {
    if (previous.user && state.user?.id !== previous.user.id) client.clear()
  })

  return client
}

export function getQueryClient() {
  if (!queryClient) {
    queryClient = makeQueryClient()
  }

  return queryClient
}
