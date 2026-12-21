import { useOnlineStatus } from '#/hooks/use-online-status'

export function OfflineBanner() {
  const online = useOnlineStatus()

  if (online) return null

  return (
    <p
      className="sticky top-0 z-10 bg-warn-soft px-4 py-2 text-center text-sm text-warn-ink"
      role="status"
    >
      Sedang offline. Aplikasi tetap bisa dipakai dengan data di perangkat ini.
    </p>
  )
}
