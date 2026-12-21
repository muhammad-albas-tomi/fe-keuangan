import { useId } from 'react'

import { cx } from '#/components/ui/cx'
import { ACCOUNT_ICONS, AccountIcon } from '#/lib/accounts/icons'

export interface IconPickerProps {
  value: string
  onChange: (key: string) => void
  disabled?: boolean
}

// Radio native bersama label ber-ikon: panah berpindah ikon, Tab masuk satu
// kali ke grup, dan nama ikon dibaca pembaca layar (teks `sr-only`).
export function IconPicker({ value, onChange, disabled }: IconPickerProps) {
  const id = useId()
  const labelId = `${id}-label`

  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-medium text-ink" id={labelId}>
        Ikon
      </span>
      <div
        aria-labelledby={labelId}
        className="grid grid-cols-5 gap-2"
        role="radiogroup"
      >
        {ACCOUNT_ICONS.map((icon) => (
          <label
            className={cx(
              'flex h-12 cursor-pointer items-center justify-center rounded-control border border-line text-ink-muted transition-colors hover:bg-canvas',
              'has-checked:border-brand has-checked:bg-accent has-checked:text-brand',
              'has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand',
              'has-disabled:cursor-not-allowed has-disabled:opacity-50',
            )}
            key={icon.key}
          >
            <input
              checked={icon.key === value}
              className="sr-only"
              disabled={disabled}
              name={id}
              type="radio"
              value={icon.key}
              onChange={() => onChange(icon.key)}
            />
            <AccountIcon name={icon.key} />
            <span className="sr-only">{icon.label}</span>
          </label>
        ))}
      </div>
    </div>
  )
}
