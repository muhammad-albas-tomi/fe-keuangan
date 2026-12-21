import '@testing-library/jest-dom'

// jsdom tidak mengimplementasikan scrollTo, sementara scroll restoration
// router memanggilnya di setiap navigasi.
window.scrollTo = jest.fn()

// TanStack Router memakai Web API Response/Headers untuk redirect() di
// beforeLoad/loader, sementara jsdom tidak menyediakannya. Polyfill minimal
// cukup untuk instanceof + options di isRedirect.
class HeadersPolyfill {
  private map = new Map<string, string>()

  constructor(init?: HeadersInit) {
    if (!init) return

    if (init instanceof HeadersPolyfill) {
      init.map.forEach((value, key) => this.map.set(key, value))

      return
    }

    if (Array.isArray(init)) {
      init.forEach(([key, value]) => this.set(key, value))

      return
    }

    Object.entries(init).forEach(([key, value]) => this.set(key, value))
  }

  private normalize(name: string) {
    return name.toLowerCase()
  }

  append(name: string, value: string) {
    const key = this.normalize(name)
    const existing = this.map.get(key)

    this.map.set(key, existing ? `${existing}, ${value}` : value)
  }

  set(name: string, value: string) {
    this.map.set(this.normalize(name), value)
  }

  get(name: string) {
    return this.map.get(this.normalize(name)) ?? null
  }

  has(name: string) {
    return this.map.has(this.normalize(name))
  }

  delete(name: string) {
    this.map.delete(this.normalize(name))
  }
}

class ResponsePolyfill {
  status: number
  statusText: string
  headers: HeadersPolyfill
  body: unknown

  constructor(
    body?: unknown,
    init?: { status?: number; statusText?: string; headers?: HeadersInit },
  ) {
    this.body = body
    this.status = init?.status ?? 200
    this.statusText = init?.statusText ?? ''
    this.headers = new HeadersPolyfill(init?.headers)
  }
}

if (typeof globalThis.Response === 'undefined') {
  // @ts-expect-error polyfill sengaja minimal untuk kebutuhan router di test
  globalThis.Response = ResponsePolyfill
}

if (typeof globalThis.Headers === 'undefined') {
  // @ts-expect-error polyfill sengaja minimal untuk kebutuhan router di test
  globalThis.Headers = HeadersPolyfill
}
