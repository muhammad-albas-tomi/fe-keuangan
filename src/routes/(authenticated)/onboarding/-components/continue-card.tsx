import { Link } from '@tanstack/react-router'

import { StatusBadge } from '#/components/ui'
import { cardClass, cx, focusRing } from '#/components/ui/cx'
import { ONBOARDING_STEPS } from '#/lib/onboarding/progress'
import { useOnboardingData } from '#/lib/onboarding/queries'

/**
 * Kartu "lanjutkan penyiapan" untuk Beranda (F02-4, D-33): tampil sampai
 * pemasukan terisi. Mengambil datanya sendiri; `null` selama dimuat atau bila
 * tidak ada yang perlu dilanjutkan.
 */
export function OnboardingContinueCard() {
  const data = useOnboardingData()

  if (data.status !== 'ready') return null
  if (data.budget !== null && data.budget.income !== null) return null

  const filled = ONBOARDING_STEPS.filter((step) => data.progress.done[step])

  return (
    <section
      aria-label="Lanjutkan penyiapan"
      className={cx(cardClass, 'flex flex-col items-start gap-3 p-6')}
    >
      <StatusBadge tone="warn">
        {filled.length}/{ONBOARDING_STEPS.length} langkah terisi
      </StatusBadge>
      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-normal tracking-tight text-ink">
          Isi pemasukan untuk melihat batas harian
        </h2>
        <p className="text-sm text-ink-muted">
          Lanjutkan penyiapan dari pemasukan bulananmu. Cuma beberapa menit.
        </p>
      </div>
      <Link
        className={cx(
          'inline-flex min-h-12 items-center justify-center rounded-full bg-brand px-6 text-base font-medium text-brand-ink transition-colors hover:bg-brand-hover',
          focusRing,
        )}
        to="/onboarding"
      >
        Lanjutkan
      </Link>
    </section>
  )
}
