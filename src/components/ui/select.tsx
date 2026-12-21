import type { ComponentProps } from 'react'

import { cx } from './cx'
import { FieldShell, controlClass } from './field'
import type { FieldProps } from './field'

export interface SelectOption {
  value: string
  label: string
  disabled?: boolean
}

export interface SelectProps
  extends FieldProps, Omit<ComponentProps<'select'>, 'children'> {
  options: ReadonlyArray<SelectOption>
  /** Opsi kosong (`value=""`) di urutan pertama, mis. "Pilih akun". */
  placeholder?: string
}

// <select> native dipakai sengaja: picker bawaan OS ramah sentuh dan
// aksesibilitasnya sudah lengkap di mobile.
export function Select({
  id,
  label,
  hint,
  error,
  options,
  placeholder,
  className,
  'aria-describedby': describedBy,
  ...props
}: SelectProps) {
  return (
    <FieldShell
      describedBy={describedBy}
      error={error}
      hint={hint}
      id={id}
      label={label}
    >
      {(control) => (
        <div className="relative">
          <select
            {...props}
            {...control}
            className={controlClass(
              control['aria-invalid'] === true,
              cx('appearance-none pr-11', className),
            )}
          >
            {placeholder !== undefined ? (
              <option disabled={props.required} value="">
                {placeholder}
              </option>
            ) : null}
            {options.map((option) => (
              <option
                disabled={option.disabled}
                key={option.value}
                value={option.value}
              >
                {option.label}
              </option>
            ))}
          </select>
          <svg
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 right-4 size-5 -translate-y-1/2 text-ink-muted"
            fill="none"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="1.75"
            viewBox="0 0 24 24"
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
        </div>
      )}
    </FieldShell>
  )
}
