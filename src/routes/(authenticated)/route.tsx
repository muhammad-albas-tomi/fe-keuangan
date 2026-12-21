import { createFileRoute, redirect } from '@tanstack/react-router'

import { AppShell } from '#/components/layout/app-shell'
import { refreshSession } from '#/lib/auth'
import { openOffline } from '#/lib/auth/offline'
import { useSessionRecovery } from '#/lib/auth/recovery'
import { authStore } from '#/lib/auth/store'
import { useTransactionSync } from '#/lib/sync/use-transaction-sync'

function AuthenticatedLayout() {
  useSessionRecovery()
  useTransactionSync()

  return <AppShell />
}

export const Route = createFileRoute('/(authenticated)')({
  component: AuthenticatedLayout,
  // D-18: token tidak dipersist, jadi saat aplikasi dibuka (status `unknown`)
  // sesi dipulihkan dari cookie refresh HttpOnly. Status `offline` dicoba lagi.
  beforeLoad: async ({ location }) => {
    const { status } = authStore.getState()

    if (status === 'authenticated') return

    const result = status === 'anonymous' ? status : await refreshSession()

    // Buka offline: profil pemilik ada di perangkat, jadi aplikasi terbuka
    // baca-saja (tanpa token) sampai koneksi kembali.
    if (result === 'offline') {
      if (!(await openOffline())) {
        throw redirect({ to: '/sign-in', search: { offline: 1 } })
      }
    } else if (result !== 'authenticated') {
      throw redirect({ to: '/sign-in', search: { redirect: location.href } })
    }
  },
})
