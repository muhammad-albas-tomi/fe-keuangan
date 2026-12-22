import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { runInNewContext } from 'node:vm'

// public/push-handler.js adalah skrip klasik untuk ServiceWorkerGlobalScope
// (K-S4-2a). Dijalankan di konteks vm terpisah dengan `self` palsu: hanya
// `self` dan `URL` yang tersedia, jadi akses jaringan (fetch dsb.) gagal.
const SOURCE = readFileSync(
  join(process.cwd(), 'public/push-handler.js'),
  'utf8',
)
const ORIGIN = 'https://app.test'
const ICON = '/icons/icon-192.png'
const GENERIC = {
  title: 'Batas Harian',
  body: 'Buka aplikasi untuk melihat info terbaru.',
}

type Listener = (event: unknown) => void

type FakeWindow = {
  url: string
  focused: boolean
  focus: jest.Mock<Promise<FakeWindow>>
  navigate: jest.Mock<Promise<FakeWindow | null>, [string]>
}

function fakeWindow(url: string, focused = false): FakeWindow {
  const client: FakeWindow = {
    url,
    focused,
    focus: jest.fn(() => Promise.resolve(client)),
    navigate: jest.fn((href: string) =>
      Promise.resolve({ ...client, url: href }),
    ),
  }

  return client
}

function loadHandler(windows: FakeWindow[] = []) {
  const listeners = new Map<string, Listener>()
  const showNotification = jest.fn<
    Promise<void>,
    [string, NotificationOptions]
  >(() => Promise.resolve())
  const openWindow = jest.fn((_href: string) => Promise.resolve(null))
  const matchAll = jest.fn((_options: unknown) => Promise.resolve(windows))
  const self = {
    location: { origin: ORIGIN },
    registration: { showNotification },
    clients: { matchAll, openWindow },
    addEventListener: (type: string, listener: Listener) => {
      listeners.set(type, listener)
    },
  }

  runInNewContext(SOURCE, { self, URL })

  function dispatch(type: string, event: object): Promise<unknown> {
    const listener = listeners.get(type)
    if (!listener) throw new Error(`tidak ada penangan ${type}`)

    let pending: Promise<unknown> | undefined
    listener({
      ...event,
      waitUntil: (promise: Promise<unknown>) => {
        pending = promise
      },
    })
    if (!pending) throw new Error(`${type} tanpa waitUntil`)

    return pending
  }

  return {
    showNotification,
    openWindow,
    matchAll,
    push: (data: { json: () => unknown } | null) => dispatch('push', { data }),
    click: (data: unknown) => {
      const close = jest.fn()

      return {
        close,
        done: dispatch('notificationclick', {
          notification: { data, close },
        }),
      }
    },
  }
}

const json = (value: unknown) => ({ json: () => value })
const text = (raw: string) => ({ json: () => JSON.parse(raw) as unknown })

describe('push-handler: push', () => {
  it('muatan sah → showNotification dengan judul, isi, tag, ikon, data.url', async () => {
    const handler = loadHandler()

    await handler.push(
      json({
        kind: 'limit100',
        title: 'Batas terlewat',
        body: 'Batas hari ini terlewati (Rp 120.000 dari Rp 100.000)',
        url: '/reports?periodStart=2026-12-01',
        tag: 'limit-2026-12-22',
      }),
    )

    expect(handler.showNotification).toHaveBeenCalledTimes(1)
    expect(handler.showNotification).toHaveBeenCalledWith('Batas terlewat', {
      body: 'Batas hari ini terlewati (Rp 120.000 dari Rp 100.000)',
      tag: 'limit-2026-12-22',
      icon: ICON,
      badge: ICON,
      data: { url: '/reports?periodStart=2026-12-01' },
    })
  })

  it.each([
    ['kosong', null],
    ['bukan JSON', text('{rusak')],
    ['JSON bukan objek', json('teks')],
    ['JSON null', json(null)],
    ['tanpa isi', json({ title: 'Judul', url: '/x', tag: 't' })],
    ['judul kosong', json({ title: '  ', body: 'Isi', tag: 't' })],
    ['judul bukan teks', json({ title: 1, body: 'Isi' })],
  ])('muatan %s → notifikasi generik tanpa tag', async (_label, data) => {
    const handler = loadHandler()

    await handler.push(data)

    expect(handler.showNotification).toHaveBeenCalledTimes(1)
    const [title, options] = handler.showNotification.mock.calls[0]
    expect(title).toBe(GENERIC.title)
    expect(options).toEqual({
      body: GENERIC.body,
      icon: ICON,
      badge: ICON,
      data: { url: '/' },
    })
    expect(options).not.toHaveProperty('tag')
  })

  it.each([
    'https://evil.test/x',
    '//evil.test',
    'javascript:alert(1)',
    '/\\evil.test',
    '/\t/evil.test',
    'reports',
    42,
  ])('url muatan %p bukan path sesama origin → data.url "/"', async (url) => {
    const handler = loadHandler()

    await handler.push(json({ title: 'Judul', body: 'Isi', url, tag: 't' }))

    expect(handler.showNotification.mock.calls[0][1].data).toEqual({
      url: '/',
    })
  })
})

describe('push-handler: notificationclick', () => {
  it('jendela terbuka → tutup notifikasi, fokus, navigasi ke URL', async () => {
    const existing = fakeWindow(`${ORIGIN}/`)
    const handler = loadHandler([existing])

    const { close, done } = handler.click({ url: '/reports' })
    await done

    expect(close).toHaveBeenCalledTimes(1)
    expect(handler.matchAll).toHaveBeenCalledWith({
      type: 'window',
      includeUncontrolled: true,
    })
    expect(existing.focus).toHaveBeenCalledTimes(1)
    expect(existing.navigate).toHaveBeenCalledWith(`${ORIGIN}/reports`)
    expect(handler.openWindow).not.toHaveBeenCalled()
  })

  it('mendahulukan jendela yang sedang fokus; URL sama → tanpa navigasi ulang', async () => {
    const other = fakeWindow(`${ORIGIN}/budget`)
    const focused = fakeWindow(`${ORIGIN}/reports`, true)
    const handler = loadHandler([other, focused])

    await handler.click({ url: '/reports' }).done

    expect(focused.focus).toHaveBeenCalledTimes(1)
    expect(focused.navigate).not.toHaveBeenCalled()
    expect(other.focus).not.toHaveBeenCalled()
    expect(handler.openWindow).not.toHaveBeenCalled()
  })

  it('tanpa jendela terbuka → openWindow ke URL', async () => {
    const handler = loadHandler([])

    const { close, done } = handler.click({ url: '/reports' })
    await done

    expect(close).toHaveBeenCalledTimes(1)
    expect(handler.openWindow).toHaveBeenCalledWith(`${ORIGIN}/reports`)
  })

  it('navigasi ditolak (jendela belum dikendalikan SW) → openWindow', async () => {
    const existing = fakeWindow(`${ORIGIN}/`)
    existing.navigate.mockRejectedValueOnce(new TypeError('not controlled'))
    const handler = loadHandler([existing])

    await handler.click({ url: '/goals' }).done

    expect(handler.openWindow).toHaveBeenCalledWith(`${ORIGIN}/goals`)
  })

  it.each([
    ['URL eksternal', { url: 'https://evil.test/phish' }],
    ['URL //', { url: '//evil.test/phish' }],
    ['javascript:', { url: 'javascript:alert(1)' }],
    ['backslash', { url: '/\\evil.test' }],
    ['tanpa data', null],
    ['tanpa url', {}],
  ])('%s → jatuh ke "/"', async (_label, data) => {
    const existing = fakeWindow(`${ORIGIN}/budget`)
    const handler = loadHandler([existing])

    await handler.click(data).done

    expect(existing.navigate).toHaveBeenCalledWith(`${ORIGIN}/`)

    const empty = loadHandler([])
    await empty.click(data).done

    expect(empty.openWindow).toHaveBeenCalledWith(`${ORIGIN}/`)
  })
})
