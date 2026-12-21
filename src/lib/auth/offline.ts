import { getCachedSessionUser } from '#/lib/db/owner'
import { getPinStatus } from '#/lib/lock/pin'

import { authStore } from './store'

/**
 * Buka offline (D-18, S1-FE-12): refresh gagal karena jaringan, tetapi
 * perangkat memegang profil pemilik (`kv['session.user']`) **dan** PIN. Profil
 * dipasang ke store (status tetap `offline`, tanpa access token) supaya layar
 * bisa membaca data lokal setelah PIN benar. Tanpa salah satunya (atau bila
 * penyimpanan tidak terbaca) offline tidak cukup bukti kepemilikan dan
 * pemanggil harus mengarahkan ke layar masuk.
 *
 * @returns `true` bila aplikasi boleh dibuka dalam mode baca-saja.
 */
export async function openOffline(): Promise<boolean> {
  try {
    const [user, pin] = await Promise.all([
      getCachedSessionUser(),
      getPinStatus(),
    ])

    if (!user || !pin.configured) return false

    authStore.getState().restoreOfflineUser(user)

    return true
  } catch {
    return false
  }
}
