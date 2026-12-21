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
    <div className="flex flex-col gap-1">
      <span className="text-sm font-medium text-slate-700" id={labelId}>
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
              'flex h-12 cursor-pointer items-center justify-center rounded-lg border border-slate-200 text-slate-500 transition-colors hover:bg-slate-50',
              'has-checked:border-teal-700 has-checked:bg-teal-50 has-checked:text-teal-800',
              'has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-teal-700',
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
