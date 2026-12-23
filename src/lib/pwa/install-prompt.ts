import { useSyncExternalStore } from 'react'

import { resolveTimeZone, localDateIn } from '#/lib/daily-limit/today'
import { PWA_FIRST_VISIT_KEY, PWA_INSTALL_DISMISSED_KEY } from '#/lib/db/schema'
import { kvGet, kvSet } from '#/lib/db/stores'

// Belum ada di lib.dom: hanya peramban Chromium yang mengirimnya.
export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

export type InstallPromptState = {
  /** `beforeinstallprompt` tersimpan dan bisa dipakai sekali. */
  canPrompt: boolean
  /** Aplikasi baru saja dipasang dari tab ini (`appinstalled`). */
  installed: boolean
}

export type InstallOutcome = 'accepted' | 'dismissed' | 'unavailable'

let deferred: BeforeInstallPromptEvent | null = null
let snapshot: InstallPromptState = { canPrompt: false, installed: false }
const listeners = new Set<() => void>()

function update(next: InstallPromptState) {
  snapshot = next
  listeners.forEach((listener) => listener())
}

// Dipasang saat modul dimuat (diimpor `main.tsx`), karena peristiwa ini bisa
// datang sebelum komponen mana pun ter-mount. `preventDefault` menahan
// tawaran bawaan peramban; aplikasi menawarkan sendiri pada kunjungan berulang.
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    deferred = event as BeforeInstallPromptEvent
    update({ ...snapshot, canPrompt: true })
  })
  window.addEventListener('appinstalled', () => {
    deferred = null
    update({ canPrompt: false, installed: true })
  })
}

function subscribe(listener: () => void) {
  listeners.add(listener)

  return () => {
    listeners.delete(listener)
  }
}

export function useInstallPrompt(): InstallPromptState {
  return useSyncExternalStore(subscribe, () => snapshot)
}

/** Tampilkan dialog pasang bawaan peramban (sekali per peristiwa). */
export async function promptInstall(): Promise<InstallOutcome> {
  const event = deferred

  if (!event) return 'unavailable'

  deferred = null
  update({ ...snapshot, canPrompt: false })
  await event.prompt()

  return (await event.userChoice).outcome
}

/**
 * Spanduk pasang hanya untuk kunjungan berulang: hari lokal perangkat setelah
 * kunjungan pertama yang tercatat, dan belum pernah ditutup. Kunjungan pertama
 * dicatat di sini.
 */
export async function isInstallBannerDue(now: Date): Promise<boolean> {
  const today = localDateIn(resolveTimeZone(undefined), now)
  const [firstVisit, dismissed] = await Promise.all([
    kvGet<string>(PWA_FIRST_VISIT_KEY),
    kvGet<boolean>(PWA_INSTALL_DISMISSED_KEY),
  ])

  if (dismissed === true) return false

  if (typeof firstVisit !== 'string') {
    await kvSet(PWA_FIRST_VISIT_KEY, today)

    return false
  }

  return today > firstVisit
}

/** Spanduk ditutup: tidak ditawarkan lagi di perangkat ini. */
export async function dismissInstallBanner(): Promise<void> {
  await kvSet(PWA_INSTALL_DISMISSED_KEY, true)
}
