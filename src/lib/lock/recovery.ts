import { useEffect } from 'react'
import { useStore } from 'zustand'

import { refreshSession } from '#/lib/auth'
import { authStore } from '#/lib/auth/store'
import { navigation } from '#/lib/axios'

/**
 * Selama sesi `offline` (dibuka dari cache perangkat), koneksi yang kembali
 * memicu refresh. Berhasil → status `authenticated` dan app lanjut normal
 * (sinkron boleh jalan lagi). Ditolak → sesi sudah tidak berlaku, ke layar
 * masuk. Masih gagal karena jaringan → tetap baca-saja sampai `online`
 * berikutnya. Berjalan juga saat layar kunci tampil: sesi di memori bukan
 * bagian dari gerbang UI.
 */
export function useSessionRecovery() {
  const offline = useStore(authStore, (state) => state.status === 'offline')

  useEffect(() => {
    if (!offline) return

    const recover = () => {
      void refreshSession().then((result) => {
        if (result === 'anonymous') {
          navigation.toSignIn({
            redirect:
              window.location.pathname +
              window.location.search +
              window.location.hash,
          })
        }
      })
    }

    window.addEventListener('online', recover)

    return () => window.removeEventListener('online', recover)
  }, [offline])
}
