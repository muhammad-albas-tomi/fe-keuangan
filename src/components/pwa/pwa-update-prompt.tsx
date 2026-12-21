import { captureException } from '@sentry/react'
import { useRegisterSW } from 'virtual:pwa-register/react'

// Mendaftarkan service worker (registerType 'prompt', A-8) dan menawarkan
// muat ulang saat versi baru siap, agar pembaruan tidak memotong isian
// pengguna di tengah jalan.
export function PwaUpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    offlineReady: [offlineReady, setOfflineReady],
    updateServiceWorker,
  } = useRegisterSW({ onRegisterError: captureException })

  if (!needRefresh && !offlineReady) return null

  const close = () => {
    setNeedRefresh(false)
    setOfflineReady(false)
  }

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-50 mx-auto w-full max-w-md px-4 pb-[calc(env(safe-area-inset-bottom)+1rem)]">
      <div
        className="pointer-events-auto flex items-center gap-3 rounded-lg bg-slate-900 px-4 py-3 text-sm text-white shadow-lg"
        role="alert"
      >
        <p className="flex-1">
          {needRefresh
            ? 'Versi baru tersedia.'
            : 'Aplikasi siap dipakai saat offline.'}
        </p>
        {needRefresh && (
          <button
            className="font-semibold text-teal-300"
            onClick={() => void updateServiceWorker(true)}
            type="button"
          >
            Muat ulang
          </button>
        )}
        <button className="text-slate-300" onClick={close} type="button">
          {needRefresh ? 'Nanti' : 'Tutup'}
        </button>
      </div>
    </div>
  )
}
