import { createFileRoute } from '@tanstack/react-router'

import { noticeClass, pageTitleClass } from '#/components/ui/cx'
import { useOnlineStatus } from '#/hooks/use-online-status'

import { NotificationDeviceSection } from './-components/notification-device-section'
import { NotificationSettingsSection } from './-components/notification-settings-section'

export const Route = createFileRoute('/(authenticated)/profile/notifications')({
  component: NotificationsPage,
})

/** Profil > Notifikasi (F10-2, F10-3, F10-4). Hanya online (A-S4-5). */
function NotificationsPage() {
  const online = useOnlineStatus()

  return (
    <div className="flex flex-col gap-8">
      <h1 className={pageTitleClass}>Notifikasi</h1>

      {online ? null : (
        <p className={noticeClass} role="status">
          Kamu sedang offline. Mengaktifkan, menguji, dan mengubah pengaturan
          notifikasi butuh internet.
        </p>
      )}

      <NotificationDeviceSection online={online} />
      <NotificationSettingsSection online={online} />
    </div>
  )
}
