import { useNavigate } from '@tanstack/react-router'
import { useEffect } from 'react'

import { useOnlineStatus } from '#/hooks/use-online-status'
import { useBudget } from '#/lib/budgets/queries'
import { ONBOARDING_DISMISSED_KEY } from '#/lib/db/schema'
import { kvGet } from '#/lib/db/stores'

// Penanda per tab: kembali dari onboarding tanpa menyelesaikannya tidak
// melempar pengguna ke sana lagi di sesi yang sama.
const AUTO_OPENED_KEY = 'batas-harian:onboarding-auto-opened'

/**
 * Onboarding terbuka otomatis sekali untuk pengguna yang belum pernah punya
 * anggaran dan belum menutup onboarding di perangkat ini (D-33, A-29).
 * Hanya bila anggaran benar-benar dari server: onboarding butuh internet
 * (A-14) dan `null` dari cache bisa saja basi.
 *
 * `suppressed` (mis. form catat sedang dibuka): jatah "sekali" dianggap
 * terpakai tanpa mengalihkan pengguna, karena mencatat lebih dulu daripada
 * penyiapan.
 */
export function useAutoOpenOnboarding(suppressed: boolean) {
  const online = useOnlineStatus()
  const { data } = useBudget()
  const navigate = useNavigate()
  const eligible = online && data?.source === 'server' && data.budget === null

  useEffect(() => {
    if (!eligible || sessionStorage.getItem(AUTO_OPENED_KEY)) return

    let active = true

    kvGet<boolean>(ONBOARDING_DISMISSED_KEY)
      .then((dismissed) => {
        if (!active || dismissed === true) return
        if (sessionStorage.getItem(AUTO_OPENED_KEY)) return

        sessionStorage.setItem(AUTO_OPENED_KEY, '1')

        if (!suppressed) void navigate({ href: '/onboarding', replace: true })
      })
      .catch(() => undefined)

    return () => {
      active = false
    }
  }, [eligible, suppressed, navigate])
}
