import { useId } from 'react'

import { cx } from '#/components/ui/cx'

export interface NotificationSwitchProps {
  label: string
  description: string
  checked: boolean
  disabled?: boolean
  onChange: (checked: boolean) => void
}

/**
 * Saklar satu jenis notifikasi: `<input type="checkbox" role="switch">`
 * native (Spasi untuk mengubah, status dibacakan sebagai nyala/mati). Teks
 * "Nyala"/"Mati" ikut tampil agar status tidak hanya terbaca dari warna.
 */
export function NotificationSwitch({
  label,
  description,
  checked,
  disabled = false,
  onChange,
}: NotificationSwitchProps) {
  const id = useId()
  const labelId = `${id}-label`
  const descriptionId = `${id}-description`

  return (
    <label
      className="flex min-h-16 cursor-pointer items-center gap-3 px-5 py-3 has-disabled:cursor-not-allowed has-disabled:opacity-60"
      htmlFor={id}
    >
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-base font-medium text-ink" id={labelId}>
          {label}
        </span>
        <span className="text-sm text-ink-muted" id={descriptionId}>
          {description}
        </span>
      </span>
      <span
        aria-hidden="true"
        className="w-9 text-right text-xs text-ink-muted"
      >
        {checked ? 'Nyala' : 'Mati'}
      </span>
      <input
        aria-describedby={descriptionId}
        aria-labelledby={labelId}
        checked={checked}
        className="peer sr-only"
        disabled={disabled}
        id={id}
        role="switch"
        type="checkbox"
        onChange={(event) => onChange(event.target.checked)}
      />
      <span
        aria-hidden="true"
        className={cx(
          'relative h-7 w-12 shrink-0 rounded-full bg-line-strong transition-colors peer-checked:bg-brand',
          'after:absolute after:top-1 after:left-1 after:size-5 after:rounded-full after:bg-surface after:shadow-card after:transition-transform peer-checked:after:translate-x-5',
          'peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand',
        )}
      />
    </label>
  )
}
