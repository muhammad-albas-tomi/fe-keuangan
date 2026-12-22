import { captureException } from '@sentry/react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { useEffect } from 'react'

// Kabar "siap offline" hanya informasi: hilang sendiri supaya tidak menutupi
// tombol di dasar layar (mis. Lanjut/Lewati onboarding) saat pertama dibuka.
const OFFLINE_READY_MS = 6_000

// Mendaftarkan service worker (registerType 'prompt', A-8) dan menawarkan
// muat ulang saat versi baru siap, agar pembaruan tidak memotong isian
// pengguna di tengah jalan.
export function PwaUpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    offlineReady: [offlineReady, setOfflineReady],
    updateServiceWorker,
  } = useRegisterSW({ onRegisterError: captureException })

  useEffect(() => {
    if (!offlineReady || needRefresh) return

    const timer = setTimeout(() => setOfflineReady(false), OFFLINE_READY_MS)

    return () => clearTimeout(timer)
  }, [offlineReady, needRefresh, setOfflineReady])

  if (!needRefresh && !offlineReady) return null

  const close = () => {
    setNeedRefresh(false)
    setOfflineReady(false)
  }

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-50 mx-auto w-full max-w-md px-4 pb-[calc(env(safe-area-inset-bottom)+1rem)]">
      <div
        className="pointer-events-auto flex items-center gap-3 rounded-card bg-brand px-5 py-3 text-sm text-brand-ink shadow-card"
        role="alert"
      >
        <p className="flex-1">
          {needRefresh
            ? 'Versi baru tersedia.'
            : 'Aplikasi siap dipakai saat offline.'}
        </p>
        {needRefresh && (
          <button
            className="min-h-11 px-1 font-semibold text-accent"
            onClick={() => void updateServiceWorker(true)}
            type="button"
          >
            Muat ulang
          </button>
        )}
        <button
          className="min-h-11 px-1 text-brand-ink/80"
          onClick={close}
          type="button"
        >
          {needRefresh ? 'Nanti' : 'Tutup'}
        </button>
      </div>
    </div>
  )
}
