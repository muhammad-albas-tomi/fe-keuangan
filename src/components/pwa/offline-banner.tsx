import { useOnlineStatus } from '#/hooks/use-online-status'

export function OfflineBanner() {
  const online = useOnlineStatus()

  if (online) return null

  return (
    <p
      className="sticky top-0 z-10 bg-amber-100 px-4 py-2 text-center text-sm text-amber-900"
      role="status"
    >
      Sedang offline. Aplikasi tetap bisa dipakai dengan data di perangkat ini.
    </p>
  )
}
