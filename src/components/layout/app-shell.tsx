import { Outlet, useLocation } from '@tanstack/react-router'
import { useEffect } from 'react'

import { InstallBanner } from '#/components/pwa/install-banner'
import { OfflineBanner } from '#/components/pwa/offline-banner'
import { SyncIndicator } from '#/components/sync/sync-indicator'
import { requestPersistentStorage } from '#/lib/pwa/persist-storage'
import { usePushOwnerGuard } from '#/lib/pwa/push-status'

import { BottomNav } from './bottom-nav'
import { NAV_ITEMS } from './nav-items'

// Kerangka layar terproteksi: satu kolom mobile-first (max-w-md) yang
// menghormati safe-area inset perangkat berponi/home indicator. Di layar
// lebar, kolom krem berdiri di atas latar hijau tua.
export function AppShell() {
  // Onboarding adalah alur layar penuh (K-12): navigasi bawah disembunyikan.
  const inOnboarding = useLocation({
    select: (location) => /^\/onboarding(\/|$)/.test(location.pathname),
  })

  useEffect(() => {
    void requestPersistentStorage()
  }, [])
  usePushOwnerGuard()

  return (
    <div className="min-h-dvh bg-brand text-ink">
      <div
        className="mx-auto flex min-h-dvh w-full max-w-md flex-col bg-canvas pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)]"
        data-testid="app-shell"
      >
        <OfflineBanner />
        <SyncIndicator />
        {inOnboarding ? null : <InstallBanner />}
        <main className="flex flex-1 flex-col px-5 py-6">
          <Outlet />
        </main>
        {inOnboarding ? null : (
          <div className="sticky bottom-0 bg-surface pb-[env(safe-area-inset-bottom)]">
            <BottomNav items={NAV_ITEMS} />
          </div>
        )}
      </div>
    </div>
  )
}
