import { createFileRoute, redirect } from '@tanstack/react-router'

import { AppShell } from '#/components/layout/app-shell'
import { getAuthCookie } from '#/lib/auth/cookies'

export const Route = createFileRoute('/(authenticated)')({
  component: AppShell,
  beforeLoad: () => {
    const cookie = getAuthCookie()

    if (!cookie?.data.accessToken) {
      throw redirect({ to: '/sign-in' })
    }
  },
})
