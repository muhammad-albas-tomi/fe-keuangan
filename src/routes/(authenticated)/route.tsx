import { createFileRoute, redirect } from '@tanstack/react-router'

import { AppShell } from '#/components/layout/app-shell'
import { LockGate } from '#/components/lock/lock-gate'
import { refreshSession } from '#/lib/auth'
import { openOffline } from '#/lib/auth/offline'
import { authStore } from '#/lib/auth/store'
import { syncPinStatus } from '#/lib/lock/gate'

// K-5: sebelum PIN dibuat hanya halaman ini yang terbuka. Profil ikut
// terbuka karena memuat tombol Keluar; tujuan lain dialihkan kembali.
const PIN_SETUP_PATHS = ['/security', '/profile']

function isPinSetupPath(pathname: string) {
  const path = pathname.replace(/\/+$/, '')

  return PIN_SETUP_PATHS.includes(path)
}

function AuthenticatedLayout() {
  return (
    <LockGate>
      <AppShell />
    </LockGate>
  )
}

export const Route = createFileRoute('/(authenticated)')({
  component: AuthenticatedLayout,
  // D-18: token tidak dipersist, jadi saat aplikasi dibuka (status `unknown`)
  // sesi dipulihkan dari cookie refresh HttpOnly. Status `offline` dicoba lagi.
  beforeLoad: async ({ location }) => {
    const { status } = authStore.getState()

    if (status !== 'authenticated') {
      const result = status === 'anonymous' ? status : await refreshSession()

      // Buka offline: profil pemilik dan PIN ada di perangkat. Aplikasi
      // tetap terkunci sampai PIN benar (cold start) dan hanya bisa dibaca.
      if (result === 'offline') {
        if (!(await openOffline())) {
          throw redirect({ to: '/sign-in', search: { offline: 1 } })
        }
      } else if (result !== 'authenticated') {
        throw redirect({ to: '/sign-in', search: { redirect: location.href } })
      }
    }

    // Tanpa PIN tidak ada yang dikunci (gerbang dibuka); PIN wajib dibuat
    // dulu (K-5). Dengan PIN, keadaan terkunci cold start dibiarkan sampai
    // PIN benar, dan gerbang merender layar kunci, bukan isi halaman.
    const pin = await syncPinStatus()

    if (!pin.configured && !isPinSetupPath(location.pathname)) {
      throw redirect({ to: '/security' })
    }
  },
})
