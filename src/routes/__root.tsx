import '../styles.css'

import { Outlet, createRootRoute } from '@tanstack/react-router'

import { TanStackDevtools } from '@tanstack/react-devtools'
import { TanStackRouterDevtoolsPanel } from '@tanstack/react-router-devtools'

import { PwaUpdatePrompt } from '#/components/pwa/pwa-update-prompt'
import { Error } from '#/error'
import { NotFound } from '#/not-found'

export const Route = createRootRoute({
  component: RootComponent,
  errorComponent: Error,
  notFoundComponent: NotFound,
})

function RootComponent() {
  return (
    <>
      <Outlet />
      <PwaUpdatePrompt />
      <TanStackDevtools
        config={{
          position: 'bottom-right',
        }}
        plugins={[
          {
            name: 'TanStack Router',
            render: <TanStackRouterDevtoolsPanel />,
          },
        ]}
      />
    </>
  )
}
