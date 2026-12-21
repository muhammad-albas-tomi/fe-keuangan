import { useEffect } from 'react'

import { lockIfPinSet } from './gate'
import { useLockStore } from './store'

// Interaksi pengguna yang menandai aplikasi sedang dipakai. `scroll` tidak
// menggelembung dari elemen, jadi pendengar dipasang di fase capture.
const ACTIVITY_EVENTS = [
  'pointerdown',
  'pointermove',
  'keydown',
  'scroll',
  'touchstart',
  'wheel',
] as const

/**
 * Mengunci aplikasi setelah `timeoutMs` tanpa pointer, keyboard, scroll, atau
 * sentuhan (D-19: 60 detik). Hanya berjalan selama aplikasi terbuka; saat
 * layar kunci tampil tidak ada pewaktu. Pendengar hanya mencatat waktu
 * aktivitas terakhir, jadi `pointermove` yang rapat tidak membuat ulang
 * pewaktu.
 */
export function useIdleLock(timeoutMs: number) {
  const unlocked = useLockStore((state) => !state.locked)

  useEffect(() => {
    if (!unlocked) return

    let lastActivity = Date.now()
    let timer: ReturnType<typeof setTimeout> | undefined

    const markActive = () => {
      lastActivity = Date.now()
    }
    const check = () => {
      const idleFor = Date.now() - lastActivity

      if (idleFor >= timeoutMs) {
        // Tanpa PIN tidak ada yang dikunci; periksa lagi setelah satu periode.
        lastActivity = Date.now()
        void lockIfPinSet()
        timer = setTimeout(check, timeoutMs)
      } else {
        timer = setTimeout(check, timeoutMs - idleFor)
      }
    }

    for (const type of ACTIVITY_EVENTS) {
      document.addEventListener(type, markActive, {
        capture: true,
        passive: true,
      })
    }

    timer = setTimeout(check, timeoutMs)

    return () => {
      clearTimeout(timer)

      for (const type of ACTIVITY_EVENTS) {
        document.removeEventListener(type, markActive, { capture: true })
      }
    }
  }, [unlocked, timeoutMs])
}

/**
 * Mengunci aplikasi saat tab/PWA masuk ke background dan memastikannya saat
 * kembali (D-19: kembali dari background = kunci, tanpa ambang waktu).
 * Mengunci sudah pada `hidden` agar cuplikan app switcher tidak memperlihatkan
 * isi; pada `visible` dikunci lagi untuk kasus pendengar `hidden` tidak
 * sempat berjalan (halaman dibekukan). Idempoten.
 */
export function useBackgroundLock() {
  useEffect(() => {
    const onVisibilityChange = () => void lockIfPinSet()

    document.addEventListener('visibilitychange', onVisibilityChange)

    return () =>
      document.removeEventListener('visibilitychange', onVisibilityChange)
  }, [])
}
