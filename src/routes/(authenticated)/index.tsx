import { createFileRoute } from '@tanstack/react-router'

import { HomePage } from './-components/home-page'

type HomeSearch = {
  /** `catat` membuka form catat (shortcut PWA, F05-7). */
  aksi?: 'catat'
}

export const Route = createFileRoute('/(authenticated)/')({
  validateSearch: (search: Record<string, unknown>): HomeSearch =>
    search.aksi === 'catat' ? { aksi: 'catat' } : {},
  component: HomePage,
})
