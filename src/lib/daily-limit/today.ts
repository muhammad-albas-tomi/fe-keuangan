import { useEffect, useState } from 'react'

import { toLocalDate } from '#/shared/budget-engine/budget-engine'
import type { LocalDate } from '#/shared/budget-engine/budget-engine'

const DAY_MS = 86_400_000

/** Zona waktu sesi, atau zona perangkat bila profil belum ada. */
export function resolveTimeZone(sessionTimeZone: string | undefined) {
  return sessionTimeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone
}

/** Tanggal lokal di zona waktu IANA `timeZone` pada instan `now` (D-06). */
export function localDateIn(timeZone: string, now: Date): LocalDate {
  return toLocalDate({ instant: now.toISOString(), timeZone })
}

/**
 * Milidetik dari `now` sampai tengah malam berikutnya di `timeZone`, dengan
 * anggapan hari 24 jam. Zona di Indonesia tidak punya DST; di zona ber-DST
 * hasilnya bisa meleset hingga satu jam, dan `useToday` selalu menghitung ulang
 * tanggalnya setelah timer berbunyi atau tab kembali terlihat.
 */
export function msUntilNextLocalDay(timeZone: string, now: Date): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(now)
  const part = (type: string) =>
    Number(parts.find((p) => p.type === type)?.value)
  // Offset zona selalu kelipatan detik, jadi milidetik lokal = milidetik UTC.
  const elapsed =
    ((part('hour') % 24) * 3600 + part('minute') * 60 + part('second')) * 1000 +
    now.getMilliseconds()

  return DAY_MS - elapsed
}

/**
 * Tanggal lokal hari ini di `timeZone`. Berganti sendiri pada tengah malam
 * lokal (timer) dan dihitung ulang saat tab kembali terlihat, karena timer
 * ditahan peramban saat tab di latar atau perangkat tidur.
 */
export function useToday(timeZone: string): LocalDate {
  const [today, setToday] = useState(() => localDateIn(timeZone, new Date()))

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined

    function refresh() {
      const now = new Date()

      clearTimeout(timer)
      setToday(localDateIn(timeZone, now))
      timer = setTimeout(refresh, msUntilNextLocalDay(timeZone, now))
    }

    function onVisibilityChange() {
      if (document.visibilityState === 'visible') refresh()
    }

    refresh()
    document.addEventListener('visibilitychange', onVisibilityChange)

    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [timeZone])

  return today
}
