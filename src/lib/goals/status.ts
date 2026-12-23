import type { StatusTone } from '#/components/ui'
import type { GoalDto } from '#/types/api/goal'

/** Batas belanja: D-02, mulai 80% waspada, lebih dari 100% melewati batas. */
const SPENDING_WARN_PERCENT = 80

/**
 * Warna bilah progres target, sama di layar Target dan Beranda. Tabungan
 * selalu `bg-brand`; batas belanja mengikuti ambang D-02.
 */
export function goalProgressTone(
  goal: GoalDto,
): 'bg-brand' | 'bg-warn' | 'bg-danger' {
  if (goal.type === 'savings') return 'bg-brand'
  if (goal.progressPercent > 100) return 'bg-danger'

  return goal.progressPercent >= SPENDING_WARN_PERCENT ? 'bg-warn' : 'bg-brand'
}

/** Lencana status batas belanja ("Waspada"/"Melewati batas"), atau `null`. */
export function goalSpendingBadge(
  goal: GoalDto,
): { tone: StatusTone; label: string } | null {
  if (goal.type !== 'spending_cap') return null
  if (goal.progressPercent > 100) {
    return { tone: 'bad', label: 'Melewati batas' }
  }
  if (goal.progressPercent >= SPENDING_WARN_PERCENT) {
    return { tone: 'warn', label: 'Waspada' }
  }

  return null
}
