import * as Sentry from '@sentry/react'
import { QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider, createRouter } from '@tanstack/react-router'
import ReactDOM from 'react-dom/client'

import { AuthProvider } from '#/lib/auth/context'
// Efek samping: menangkap `beforeinstallprompt` sejak awal (NFR-PWA).
import '#/lib/pwa/install-prompt'
import { getQueryClient } from '#/lib/query'
import { env } from './config/env'
import { routeTree } from './routeTree.gen'

const router = createRouter({
  routeTree,
  defaultPreload: 'intent',
  scrollRestoration: true,
})

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}

Sentry.init({
  dsn: env.GLITCHTIP_DSN,
  tracesSampleRate: 0.01,
  environment: env.GLITCHTIP_ENVIRONMENT,
  release: env.GLITCHTIP_RELEASE,
  integrations: (defaultIntegrations) =>
    defaultIntegrations.filter(
      (integration) => integration.name !== 'BrowserSession',
    ),
})

const rootElement = document.getElementById('app')!

if (!rootElement.innerHTML) {
  const root = ReactDOM.createRoot(rootElement)
  root.render(
    <AuthProvider>
      <QueryClientProvider client={getQueryClient()}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </AuthProvider>,
  )
}
