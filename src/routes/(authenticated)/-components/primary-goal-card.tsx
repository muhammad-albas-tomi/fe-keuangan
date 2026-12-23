import { Link } from '@tanstack/react-router'
import { useMemo } from 'react'

import { StatusBadge } from '#/components/ui'
import { cardClass, cx } from '#/components/ui/cx'
import { useGoals } from '#/lib/goals/queries'
import { findPrimaryGoal } from '#/lib/goals/select'
import { goalProgressTone, goalSpendingBadge } from '#/lib/goals/status'
import { formatRupiah } from '#/utils/rupiah'

import { cardHeaderLinkClass } from './link-button'

/**
 * Kemajuan target utama (F03) dari daftar target yang sama dengan layar
 * Target (cache perangkat saat offline). `progressPercent` dihitung server,
 * tidak dihitung ulang di sini. Warna bilah dan lencana batas belanja sama
 * dengan layar Target (`#/lib/goals/status`). Selama memuat atau bila gagal,
 * kartu tidak tampil: target bukan informasi kritis Beranda.
 */
export function PrimaryGoalCard() {
  const query = useGoals()
  const goals = query.data?.goals
  const goal = useMemo(
    () => (goals ? findPrimaryGoal(goals) : undefined),
    [goals],
  )

  if (goal === undefined) return null

  if (goal === null) {
    return (
      <section
        aria-label="Target utama"
        className={cx(cardClass, 'flex flex-col gap-1 p-6')}
      >
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-base font-medium text-ink">Target utama</h2>
          <Link className={cardHeaderLinkClass} to="/goals">
            Buat target
          </Link>
        </div>
        <p className="text-sm text-ink-muted">
          Belum ada target utama. Pasang target tabungan atau batas belanja
          supaya kemajuannya terlihat di sini.
        </p>
      </section>
    )
  }

  const savings = goal.type === 'savings'
  const barPercent = Math.min(goal.progressPercent, 100)
  const badge = goalSpendingBadge(goal)

  return (
    <section
      aria-label="Target utama"
      className={cx(cardClass, 'flex flex-col gap-3 p-6')}
    >
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-base font-medium text-ink">Target utama</h2>
        <Link className={cardHeaderLinkClass} to="/goals">
          Lihat target
        </Link>
      </div>
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <p className="font-medium text-ink [overflow-wrap:anywhere]">
            {goal.name}
          </p>
          <p className="text-sm text-ink-muted">
            {savings ? 'Tabungan' : 'Batas belanja per bulan'}
          </p>
        </div>
        {badge ? (
          <StatusBadge className="shrink-0" tone={badge.tone}>
            {badge.label}
          </StatusBadge>
        ) : null}
      </div>
      <p className="flex flex-wrap items-baseline gap-x-2">
        <span className="text-3xl font-light tracking-tight text-ink tabular-nums">
          {goal.progressPercent}%
        </span>
        <span className="text-sm text-ink-muted">
          {savings
            ? `${formatRupiah(goal.savedAmount)} dari ${formatRupiah(goal.targetAmount)}`
            : `terpakai dari batas ${formatRupiah(goal.targetAmount)}`}
        </span>
      </p>
      <div
        aria-label={`Progres ${goal.name}`}
        aria-valuemax={100}
        aria-valuemin={0}
        aria-valuenow={barPercent}
        className="h-2 overflow-hidden rounded-full bg-surface-muted"
        role="progressbar"
      >
        <div
          className={cx('h-full rounded-full', goalProgressTone(goal))}
          style={{ width: `${barPercent}%` }}
        />
      </div>
    </section>
  )
}
