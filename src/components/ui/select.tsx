import type { ComponentProps } from 'react'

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
        <select
          {...props}
          {...control}
          className={controlClass(control['aria-invalid'] === true, className)}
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
      )}
    </FieldShell>
  )
}
