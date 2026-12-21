import type { ComponentProps } from 'react'

import { FieldShell, controlClass } from './field'
import type { FieldProps } from './field'

export interface TextFieldProps
  extends FieldProps, Omit<ComponentProps<'input'>, 'children'> {}

export function TextField({
  id,
  label,
  hint,
  error,
  className,
  'aria-describedby': describedBy,
  ...props
}: TextFieldProps) {
  return (
    <FieldShell
      describedBy={describedBy}
      error={error}
      hint={hint}
      id={id}
      label={label}
    >
      {(control) => (
        <input
          {...props}
          {...control}
          className={controlClass(control['aria-invalid'] === true, className)}
        />
      )}
    </FieldShell>
  )
}
