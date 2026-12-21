import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { QueryClient } from '@tanstack/react-query'
import { useEffect, useRef } from 'react'

import { useOnlineStatus } from '#/hooks/use-online-status'
import type { AccountDto } from '#/types/api/account'

import {
  cacheAccount,
  createAccount,
  deleteAccount,
  fetchAccounts,
  sortAccounts,
  uncacheAccount,
  updateAccount,
} from './api'
import type { AccountInput, AccountPatch, AccountsSnapshot } from './api'

// Bukan `as const`: tipe `Register` query key di `#/lib/query/type` menolak tuple readonly.
export const accountsQueryKey: Array<string> = ['accounts']

export function useAccounts() {
  const online = useOnlineStatus()
  const wasOnline = useRef(online)
  const query = useQuery({
    queryKey: accountsQueryKey,
    queryFn: ({ signal }) => fetchAccounts(signal),
    // `fetchAccounts` sendiri menangani offline (membaca IndexedDB), jadi
    // fungsi ini harus tetap dijalankan walau peramban melaporkan offline.
    networkMode: 'always',
    retry: false,
    refetchOnMount: true,
    // Dipicu manual di bawah: `onlineManager` TanStack tidak menganggap
    // aplikasi pernah offline bila tab dibuka saat sudah offline, sehingga
    // event `online` pertama tidak memicu refetch.
    refetchOnReconnect: false,
  })
  const { refetch } = query

  // Koneksi kembali: ganti daftar dari cache perangkat dengan data server.
  useEffect(() => {
    if (online && !wasOnline.current) void refetch()

    wasOnline.current = online
  }, [online, refetch])

  return query
}

// Respons mutasi adalah data terbaru dari server, jadi dipakai langsung
// (tanpa GET ulang) dan ditulis juga ke cache perangkat.
function applyAccount(client: QueryClient, account: AccountDto) {
  client.setQueryData<AccountsSnapshot>(accountsQueryKey, (snapshot) =>
    snapshot
      ? {
          ...snapshot,
          accounts: sortAccounts([
            ...snapshot.accounts.filter(({ id }) => id !== account.id),
            account,
          ]),
        }
      : snapshot,
  )

  return cacheAccount(account)
}

export function useCreateAccount() {
  const client = useQueryClient()

  return useMutation({
    mutationFn: (input: AccountInput) => createAccount(input),
    onSuccess: (account) => applyAccount(client, account),
  })
}

export function useUpdateAccount() {
  const client = useQueryClient()

  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: AccountPatch }) =>
      updateAccount(id, patch),
    onSuccess: (account) => applyAccount(client, account),
  })
}

export function useDeleteAccount() {
  const client = useQueryClient()

  return useMutation({
    mutationFn: (id: string) => deleteAccount(id),
    onSuccess: async (_, id) => {
      client.setQueryData<AccountsSnapshot>(accountsQueryKey, (snapshot) =>
        snapshot
          ? {
              ...snapshot,
              accounts: snapshot.accounts.filter(
                (account) => account.id !== id,
              ),
            }
          : snapshot,
      )
      await uncacheAccount(id)
    },
  })
}
