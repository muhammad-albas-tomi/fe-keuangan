// Penangan Web Push untuk service worker (F10-2, K-S4-2a).
// Dimuat `sw.js` hasil generateSW lewat `workbox.importScripts` (vite.config.ts).
// Skrip klasik di ServiceWorkerGlobalScope: tanpa modul, tanpa bundler.
// Dibungkus IIFE karena `sw.js` dan skrip yang diimpornya berbagi cakupan
// global (nama tingkat atas yang sama akan bentrok).
// Berkas ini tidak menyimpan dan tidak mengirim data apa pun ke jaringan.
// Muatan dari server: `PushPayload` (src/types/api/notifications.ts).
;(() => {
  'use strict'

  const APP_NAME = 'Batas Harian'
  const GENERIC_BODY = 'Buka aplikasi untuk melihat info terbaru.'
  const ICON = '/icons/icon-192.png'
  const BADGE = '/icons/icon-192.png'
  // Pengurai URL mengubah `\` menjadi `/` dan membuang tab/baris baru, jadi
  // '/\evil' atau '/\t/evil' bisa menjadi '//evil' (origin lain).
  // eslint-disable-next-line no-control-regex
  const UNSAFE_PATH_CHARS = /[\\\u0000-\u001f\u007f]/

  const nonEmptyString = (value) =>
    typeof value === 'string' && value.trim() !== '' ? value : null

  // Hanya path sesama origin: diawali satu '/', bukan '//', tanpa skema.
  // Selain itu '/'.
  const safePath = (value) => {
    if (
      typeof value !== 'string' ||
      !value.startsWith('/') ||
      value.startsWith('//') ||
      UNSAFE_PATH_CHARS.test(value)
    ) {
      return '/'
    }

    try {
      const origin = self.location.origin
      return new URL(value, origin).origin === origin ? value : '/'
    } catch {
      return '/'
    }
  }

  // Muatan kosong, bukan JSON, atau tanpa judul/isi → notifikasi generik.
  // Chrome tetap menampilkan notifikasi untuk setiap push (userVisibleOnly).
  const readPayload = (data) => {
    let raw = null

    try {
      raw = data ? data.json() : null
    } catch {
      raw = null
    }

    const valid = raw !== null && typeof raw === 'object'
    const title = valid ? nonEmptyString(raw.title) : null
    const body = valid ? nonEmptyString(raw.body) : null

    if (!title || !body) {
      return { title: APP_NAME, body: GENERIC_BODY, tag: null, url: '/' }
    }

    return {
      title,
      body,
      tag: nonEmptyString(raw.tag),
      url: safePath(raw.url),
    }
  }

  self.addEventListener('push', (event) => {
    const payload = readPayload(event.data)
    const options = {
      body: payload.body,
      icon: ICON,
      badge: BADGE,
      data: { url: payload.url },
    }

    if (payload.tag) options.tag = payload.tag

    event.waitUntil(self.registration.showNotification(payload.title, options))
  })

  // Fokus boleh gagal (mis. izin kedaluwarsa setelah navigasi lama): jendela
  // sudah berada di tujuan.
  const focusWindow = async (client) => {
    try {
      return (await client.focus()) ?? client
    } catch {
      return client
    }
  }

  // Arahkan jendela aplikasi yang sudah terbuka ke `path` lalu fokuskan;
  // tanpa jendela, atau jendela yang tidak bisa diarahkan → buka jendela baru.
  const openApp = async (path) => {
    const href = new URL(path, self.location.origin).href
    const windows = await self.clients.matchAll({
      type: 'window',
      includeUncontrolled: true,
    })
    const client = windows.find((item) => item.focused) ?? windows[0]

    if (!client) return self.clients.openWindow(href)

    if (client.url === href) return focusWindow(client)

    // Satu ketukan notifikasi hanya memberi SATU izin interaksi jendela, dan
    // focus() maupun openWindow() memakainya. Jadi navigate() (tanpa izin)
    // lebih dulu; openWindow() hanya bila navigate() ditolak, yaitu jendela
    // yang belum dikendalikan SW ini (kunjungan pertama, tanpa clientsClaim).
    let target
    try {
      target = await client.navigate(href)
    } catch {
      return self.clients.openWindow(href)
    }

    // null: dokumen hasil navigasi tidak terlihat oleh SW; coba jendela asal.
    return focusWindow(target ?? client)
  }

  self.addEventListener('notificationclick', (event) => {
    const url = event.notification.data?.url
    event.notification.close()
    event.waitUntil(openApp(safePath(url)))
  })
})()
