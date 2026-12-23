import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { onlineOnly } from '#/lib/query/online-only'
import type { NotificationSettings } from '#/types/api/notifications'

import {
  fetchNotificationSettings,
  fetchPushConfig,
  sendTestNotification,
  updateNotificationSettings,
} from './api'

export const pushConfigQueryKey: string[] = ['push', 'config']

export const notificationSettingsQueryKey: string[] = ['notification-settings']

/**
 * Kunci publik VAPID. Tanpa cache offline: kueri ditahan TanStack Query
 * selama offline.
 */
export function usePushConfig() {
  return useQuery({
    queryKey: pushConfigQueryKey,
    queryFn: fetchPushConfig,
    retry: false,
  })
}

/** Pengaturan notifikasi pengguna (online saja). */
export function useNotificationSettings() {
  return useQuery({
    queryKey: notificationSettingsQueryKey,
    queryFn: fetchNotificationSettings,
    retry: false,
  })
}

/** Simpan pengaturan lengkap; hasil server langsung menggantikan cache kueri. */
export function useUpdateNotificationSettings() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: onlineOnly((settings: NotificationSettings) =>
      updateNotificationSettings(settings),
    ),
    networkMode: 'always',
    onSuccess: (settings) => {
      queryClient.setQueryData(notificationSettingsQueryKey, settings)
    },
  })
}

/** Kirim notifikasi uji ke semua langganan pengguna. */
export function useSendTestNotification() {
  return useMutation({
    mutationFn: onlineOnly(() => sendTestNotification()),
    networkMode: 'always',
  })
}
