import type { ComponentProps } from 'react'

import { cx } from './cx'

export type StatusTone = 'neutral' | 'good' | 'warn' | 'bad'

export interface StatusBadgeProps extends ComponentProps<'span'> {
  tone?: StatusTone
}

const TONE_CLASS: Record<StatusTone, string> = {
  neutral: 'bg-surface-muted text-ink-muted',
  good: 'bg-accent-soft text-brand',
  warn: 'bg-warn-soft text-warn-ink',
  bad: 'bg-danger-soft text-danger',
}

/** Lencana status kecil berbentuk pill. */
export function StatusBadge({
  tone = 'neutral',
  className,
  ...props
}: StatusBadgeProps) {
  return (
    <span
      {...props}
      className={cx(
        'inline-flex items-center rounded-full px-3 py-0.5 text-xs font-medium',
        TONE_CLASS[tone],
        className,
      )}
    />
  )
}
