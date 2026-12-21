import { createFileRoute, redirect } from '@tanstack/react-router'

import { refreshSession } from '#/lib/auth'
import { authStore } from '#/lib/auth/store'

export const Route = createFileRoute('/(auth)')({
  // Pengguna yang cookie refresh-nya masih berlaku tidak perlu masuk lagi.
  beforeLoad: async () => {
    const { status } = authStore.getState()
    const result = status === 'unknown' ? await refreshSession() : status

    if (result === 'authenticated') {
      throw redirect({ to: '/' })
    }
  },
})
