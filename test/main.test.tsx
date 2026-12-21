jest.mock('@sentry/react', () => ({ init: jest.fn() }))
jest.mock('react-dom/client', () => ({
  __esModule: true,
  default: { createRoot: jest.fn() },
}))
jest.mock('#/config/env', () => ({
  env: {
    GLITCHTIP_DSN: 'https://dsn.example',
    GLITCHTIP_ENVIRONMENT: 'test',
    GLITCHTIP_RELEASE: 'abc123',
  },
}))
jest.mock('#/routeTree.gen', () => ({ routeTree: {} }))
jest.mock('@tanstack/react-router', () => ({
  RouterProvider: () => null,
  createRouter: jest.fn(() => ({})),
}))

describe('main', () => {
  const render = jest.fn()

  // resetModules membuat ulang mock, jadi ambil mock-nya setelah reset.
  const sentryInit = () =>
    jest.requireMock<{ init: jest.Mock }>('@sentry/react').init
  const createRoot = () =>
    jest.requireMock<{ default: { createRoot: jest.Mock } }>('react-dom/client')
      .default.createRoot

  beforeEach(() => {
    jest.resetModules()
    render.mockClear()
    createRoot().mockReturnValue({ render })
    document.body.innerHTML = '<div id="app"></div>'
  })

  it('inisialisasi Sentry dan me-render app ke #app yang kosong', async () => {
    await import('#/main')

    const options = sentryInit().mock.calls[0][0]
    expect(options).toMatchObject({
      dsn: 'https://dsn.example',
      environment: 'test',
      release: 'abc123',
      tracesSampleRate: 0.01,
    })
    expect(render).toHaveBeenCalledTimes(1)
  })

  it('membuang integrasi BrowserSession dari default integrations', async () => {
    await import('#/main')

    const { integrations } = sentryInit().mock.calls[0][0]
    const result = integrations([{ name: 'BrowserSession' }, { name: 'Other' }])
    expect(result).toEqual([{ name: 'Other' }])
  })

  it('tidak me-render ulang jika #app sudah berisi konten', async () => {
    document.body.innerHTML = '<div id="app"><p>sudah ada</p></div>'

    await import('#/main')

    expect(createRoot()).not.toHaveBeenCalled()
  })
})
