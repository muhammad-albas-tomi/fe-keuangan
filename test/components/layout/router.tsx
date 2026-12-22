import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router'
import { act, render } from '@testing-library/react'

// Router minimal untuk menguji komponen layout yang memakai Link/Outlet.
export async function renderInRouter(
  component: () => React.ReactNode,
  path: string = '/',
) {
  const rootRoute = createRootRoute({ component })
  const pages = ['/', '/sign-in', '/onboarding'].map((pagePath) =>
    createRoute({
      getParentRoute: () => rootRoute,
      path: pagePath,
      component: () => <p>halaman {pagePath}</p>,
    }),
  )
  const router = createRouter({
    routeTree: rootRoute.addChildren(pages),
    history: createMemoryHistory({ initialEntries: [path] }),
  })

  await act(async () => {
    render(<RouterProvider router={router} />)
  })

  return router
}
