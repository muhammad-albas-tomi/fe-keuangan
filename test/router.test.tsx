import { getRouter } from '#/router'

describe('getRouter', () => {
  it('membuat router baru dengan opsi preload dan scroll restoration', () => {
    const router = getRouter()

    expect(router.options.scrollRestoration).toBe(true)
    expect(router.options.defaultPreload).toBe('intent')
    expect(router.options.defaultPreloadStaleTime).toBe(0)
    expect(getRouter()).not.toBe(router)
  })
})
