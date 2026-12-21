import { kvSet } from '#/lib/db/stores'
import { ONBOARDING_DISMISSED_KEY } from '#/lib/db/schema'

/**
 * Menandai onboarding selesai atau ditutup di perangkat ini (A-29, K-7).
 * Penanda hanya menghentikan pembukaan otomatis; kartu "lanjutkan" tetap
 * mengikuti data server.
 */
export async function dismissOnboarding() {
  await kvSet(ONBOARDING_DISMISSED_KEY, true)
}
