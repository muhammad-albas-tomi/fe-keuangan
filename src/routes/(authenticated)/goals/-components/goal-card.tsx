import { useId } from 'react'
import type { ReactNode } from 'react'

import { formatLocalDate } from '#/components/transactions/transaction-values'
import { Button, StatusBadge } from '#/components/ui'
import type { StatusTone } from '#/components/ui'
import { cardClass, cx } from '#/components/ui/cx'
import type { GoalDto } from '#/types/api/goal'
import { formatRupiah } from '#/utils/rupiah'

import { ACTIVE_GOAL_LIMIT } from './goal-values'

export interface GoalCardProps {
  goal: GoalDto
  /** Mutasi dinonaktifkan: offline, data dari cache, atau aksi lain berjalan. */
  disabled: boolean
  /** Batas 3 target aktif tercapai: target arsip tidak bisa dibuka lagi. */
  limitReached: boolean
  onEdit: (goal: GoalDto) => void
  onDeposit: (goal: GoalDto) => void
  onMakePrimary: (goal: GoalDto) => void
  onUnarchive: (goal: GoalDto) => void
  onDelete: (goal: GoalDto) => void
}

const SPENDING_WARN_PERCENT = 80

/** Warna bilah progres: batas belanja memakai D-02 (80% waspada, >100% lewat). */
function progressTone(goal: GoalDto): 'bg-brand' | 'bg-warn' | 'bg-danger' {
  if (goal.type === 'savings') return 'bg-brand'
  if (goal.progressPercent > 100) return 'bg-danger'

  return goal.progressPercent >= SPENDING_WARN_PERCENT ? 'bg-warn' : 'bg-brand'
}

function spendingBadge(
  goal: GoalDto,
): { tone: StatusTone; label: string } | null {
  if (goal.type !== 'spending_cap') return null
  if (goal.progressPercent > 100)
    return { tone: 'bad', label: 'Melewati batas' }
  if (goal.progressPercent >= SPENDING_WARN_PERCENT) {
    return { tone: 'warn', label: 'Waspada' }
  }

  return null
}

/** Satu target: progres %, kebutuhan per bulan, perkiraan tanggal, aksi. */
export function GoalCard({
  goal,
  disabled,
  limitReached,
  onEdit,
  onDeposit,
  onMakePrimary,
  onUnarchive,
  onDelete,
}: GoalCardProps) {
  const titleId = useId()
  const archived = goal.archivedAt !== null
  const savings = goal.type === 'savings'
  const done = savings && goal.progressPercent >= 100
  const badge = spendingBadge(goal)

  return (
    <li>
      <article
        aria-labelledby={titleId}
        className={cx(
          cardClass,
          'flex flex-col gap-4 p-5',
          archived && 'opacity-80',
        )}
      >
        <header className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-0.5">
            <h3
              className="text-lg font-medium text-ink [overflow-wrap:anywhere]"
              id={titleId}
            >
              {goal.name}
            </h3>
            <p className="text-sm text-ink-muted">
              {savings
                ? `Tabungan${goal.deadline ? ` · tenggat ${formatLocalDate(goal.deadline)}` : ''}`
                : 'Batas belanja per bulan'}
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap justify-end gap-1">
            {archived ? <StatusBadge>Diarsipkan</StatusBadge> : null}
            {!archived && goal.isPrimary ? (
              <StatusBadge tone="good">Utama</StatusBadge>
            ) : null}
            {done ? <StatusBadge tone="good">Tercapai</StatusBadge> : null}
            {badge ? (
              <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>
            ) : null}
          </div>
        </header>

        <div className="flex flex-col gap-2">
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
            aria-valuenow={Math.min(goal.progressPercent, 100)}
            className="h-2 overflow-hidden rounded-full bg-surface-muted"
            role="progressbar"
          >
            <div
              className={cx('h-full rounded-full', progressTone(goal))}
              style={{ width: `${Math.min(goal.progressPercent, 100)}%` }}
            />
          </div>
        </div>

        {savings && !archived && !done ? (
          <dl className="flex flex-col gap-1 text-sm">
            {goal.monthlyNeed !== null ? (
              <Detail label="Perlu menabung">
                {formatRupiah(goal.monthlyNeed)} / bulan
              </Detail>
            ) : null}
            <Detail label="Perkiraan tercapai">
              {goal.estimatedDate
                ? formatLocalDate(goal.estimatedDate)
                : 'Belum cukup data'}
            </Detail>
          </dl>
        ) : null}

        <div className="flex flex-wrap gap-2">
          {archived ? (
            <>
              <Button
                disabled={disabled || limitReached}
                variant="outline"
                onClick={() => onUnarchive(goal)}
              >
                Buka arsip
              </Button>
              <Button
                aria-label={`Hapus ${goal.name}`}
                disabled={disabled}
                variant="ghost"
                onClick={() => onDelete(goal)}
              >
                Hapus
              </Button>
            </>
          ) : (
            <>
              {savings ? (
                <Button
                  aria-label={`Catat setoran ${goal.name}`}
                  disabled={disabled}
                  variant="secondary"
                  onClick={() => onDeposit(goal)}
                >
                  Catat setoran
                </Button>
              ) : null}
              {goal.isPrimary ? null : (
                <Button
                  aria-label={`Jadikan ${goal.name} utama`}
                  disabled={disabled}
                  variant="outline"
                  onClick={() => onMakePrimary(goal)}
                >
                  Jadikan utama
                </Button>
              )}
              <Button
                aria-label={`Ubah ${goal.name}`}
                disabled={disabled}
                variant="ghost"
                onClick={() => onEdit(goal)}
              >
                Ubah
              </Button>
            </>
          )}
        </div>
        {archived && limitReached ? (
          <p className="text-xs text-ink-muted">
            Sudah ada {ACTIVE_GOAL_LIMIT} target aktif. Arsipkan atau hapus satu
            untuk membuka arsip ini.
          </p>
        ) : null}
      </article>
    </li>
  )
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap justify-between gap-x-3">
      <dt className="text-ink-muted">{label}</dt>
      <dd className="font-medium text-ink tabular-nums">{children}</dd>
    </div>
  )
}
