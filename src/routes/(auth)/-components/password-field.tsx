import { useState } from 'react'

import { FieldShell, controlClass } from '#/components/ui/field'
import { cx, focusRing } from '#/components/ui/cx'
import type { TextFieldProps } from '#/components/ui'

/** `TextField` untuk kata sandi dengan tombol tampil/sembunyikan. */
export function PasswordField({
  id,
  label,
  hint,
  error,
  className,
  'aria-describedby': describedBy,
  ...props
}: Omit<TextFieldProps, 'type'>) {
  const [visible, setVisible] = useState(false)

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
          <input
            {...props}
            {...control}
            className={cx(
              controlClass(control['aria-invalid'] === true, className),
              'pr-12',
            )}
            type={visible ? 'text' : 'password'}
          />
          <button
            aria-label="Tampilkan kata sandi"
            aria-pressed={visible}
            className={cx(
              'absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-lg text-slate-500 hover:text-slate-800',
              focusRing,
            )}
            type="button"
            onClick={() => setVisible((current) => !current)}
          >
            <EyeIcon crossed={visible} />
          </button>
        </div>
      )}
    </FieldShell>
  )
}

function EyeIcon({ crossed }: { crossed: boolean }) {
  return (
    <svg
      aria-hidden="true"
      className="size-5"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.75"
      viewBox="0 0 24 24"
    >
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
      <circle cx="12" cy="12" r="3" />
      {crossed ? <path d="M4 4l16 16" /> : null}
    </svg>
  )
}
