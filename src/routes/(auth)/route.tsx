import { createFileRoute, redirect } from '@tanstack/react-router'

import { getAuthCookie } from '#/lib/auth/cookies'

export const Route = createFileRoute('/(auth)')({
  beforeLoad: () => {
    const cookie = getAuthCookie()

    if (cookie?.data.accessToken) {
      throw redirect({ to: '/' })
    }
  },
})
