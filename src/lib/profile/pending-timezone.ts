import { updateSessionUser } from '#/lib/auth'
import { authStore } from '#/lib/auth/store'
import { localDateIn } from '#/lib/daily-limit/today'
import type { UserDto } from '#/types/api/user'

import { fetchProfile } from './api'

/**
 * Zona tertunda sudah jatuh tempo: `effectiveOn ≤ hari ini` menurut zona sesi
 * saat ini (D-06). Server menerapkannya lewat worker; profil perlu diambil
 * ulang agar `timezone` sesi (dan `useToday`) ikut pindah.
 */
export function isPendingTimezoneDue(user: UserDto | null, now: Date): boolean {
  const pending = user?.pendingTimezone

  return (
    !!user &&
    !!pending &&
    pending.effectiveOn <= localDateIn(user.timezone, now)
  )
}

let inflight: Promise<void> | null = null

/**
 * `GET /me` sekali bila zona tertunda sudah jatuh tempo, lalu memperbarui sesi
 * (`updateSessionUser`). Hanya online dengan sesi aktif; offline tidak
 * melakukan apa pun. Kegagalan diabaikan: dicoba lagi pada pemicu berikutnya
 * (aplikasi dibuka atau tab kembali terlihat), bukan dengan polling.
 */
export function refreshDuePendingTimezone(): Promise<void> {
  if (inflight) return inflight

  const { status, user } = authStore.getState()

  if (
    status !== 'authenticated' ||
    !navigator.onLine ||
    !isPendingTimezoneDue(user, new Date())
  ) {
    return Promise.resolve()
  }

  inflight = fetchProfile()
    .then(updateSessionUser)
    .catch(() => undefined)
    .finally(() => {
      inflight = null
    })

  return inflight
}

/**
 * Pemicu muat ulang profil: saat dipasang, saat sesi menjadi aktif (aplikasi
 * dibuka, masuk, atau kembali online setelah refresh berhasil), dan saat tab
 * kembali terlihat. Mengembalikan fungsi pelepas.
 */
export function watchPendingTimezone(): () => void {
  function onVisibilityChange() {
    if (document.visibilityState === 'visible') {
      void refreshDuePendingTimezone()
    }
  }

  const unsubscribe = authStore.subscribe((state, previous) => {
    if (
      state.status === 'authenticated' &&
      previous.status !== 'authenticated'
    ) {
      void refreshDuePendingTimezone()
    }
  })

  document.addEventListener('visibilitychange', onVisibilityChange)
  void refreshDuePendingTimezone()

  return () => {
    unsubscribe()
    document.removeEventListener('visibilitychange', onVisibilityChange)
  }
}
