import { createFileRoute, redirect } from '@tanstack/react-router'

import { AppShell } from '#/components/layout/app-shell'
import { refreshSession } from '#/lib/auth'
import { authStore } from '#/lib/auth/store'

export const Route = createFileRoute('/(authenticated)')({
  component: AppShell,
  // D-18: token tidak dipersist, jadi saat aplikasi dibuka (status `unknown`)
  // sesi dipulihkan dari cookie refresh HttpOnly. Status `offline` dicoba lagi.
  beforeLoad: async ({ location }) => {
    const { status } = authStore.getState()

    if (status === 'authenticated') return

    const result = status === 'anonymous' ? status : await refreshSession()

    if (result === 'authenticated') return

    // Buka offline dengan data lokal + PIN dibuat di S1-FE-12.
    if (result === 'offline') {
      throw redirect({ to: '/sign-in', search: { offline: 1 } })
    }

    throw redirect({ to: '/sign-in', search: { redirect: location.href } })
  },
})
