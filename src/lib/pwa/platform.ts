/**
 * iPhone, iPod, atau iPad. iPadOS 13+ di Safari menyamar sebagai Mac
 * ("Macintosh" di user agent), jadi Mac dengan layar sentuh dianggap iPad:
 * Mac sungguhan tidak punya layar sentuh.
 */
export function isIosDevice(): boolean {
  const { userAgent, maxTouchPoints } = navigator

  if (/iPad|iPhone|iPod/.test(userAgent)) return true

  return /Macintosh/.test(userAgent) && maxTouchPoints > 1
}

/** Aplikasi dibuka sebagai PWA terpasang (layar utama/jendela aplikasi). */
export function isStandalone(): boolean {
  const iosStandalone = (navigator as Navigator & { standalone?: boolean })
    .standalone

  return (
    iosStandalone === true ||
    (typeof window.matchMedia === 'function' &&
      window.matchMedia('(display-mode: standalone)').matches)
  )
}

/**
 * iOS/iPadOS hanya mengizinkan Web Push untuk aplikasi yang sudah dipasang
 * ke layar utama (iOS 16.4+, F10-4). Di Safari biasa `PushManager` tidak ada,
 * jadi keadaan ini dicek sebelum "tidak didukung".
 */
export function needsIosInstall(): boolean {
  return isIosDevice() && !isStandalone()
}

/** Peramban punya service worker, Push API, dan Notification API. */
export function isPushSupported(): boolean {
  return (
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  )
}
