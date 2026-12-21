import { getCachedSessionUser } from '#/lib/db/owner'

import { authStore } from './store'

/**
 * Buka offline (D-18): refresh gagal karena jaringan, tetapi perangkat
 * memegang profil pemilik (`kv['session.user']`). Profil dipasang ke store
 * (status tetap `offline`, tanpa access token) supaya layar bisa membaca data
 * lokal. Tanpa profil (atau bila penyimpanan tidak terbaca) offline tidak
 * cukup bukti kepemilikan dan pemanggil harus mengarahkan ke layar masuk.
 *
 * @returns `true` bila aplikasi boleh dibuka dalam mode baca-saja.
 */
export async function openOffline(): Promise<boolean> {
  try {
    const user = await getCachedSessionUser()

    if (!user) return false

    authStore.getState().restoreOfflineUser(user)

    return true
  } catch {
    return false
  }
}
