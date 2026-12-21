import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'

import { Button, TextField } from '#/components/ui'
import { registerAction } from '#/lib/auth'

import { AuthLayout, AuthSwitchLink } from './-components/auth-layout'
import { PasswordField } from './-components/password-field'
import { parseRedirect } from './-components/redirect'
import { mapRegisterFailure } from './-components/register-errors'
import {
  EMAIL_MAX_LENGTH,
  NAME_MAX_LENGTH,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  USERNAME_HINT,
  USERNAME_MAX_LENGTH,
  normalizeRegisterValues,
  validateRegister,
} from './-components/validation'
import type {
  RegisterErrors,
  RegisterField,
  RegisterValues,
} from './-components/validation'

type SignUpSearch = {
  /** Path internal tujuan setelah daftar. */
  redirect?: string
}

export const Route = createFileRoute('/(auth)/sign-up')({
  validateSearch: (search: Record<string, unknown>): SignUpSearch => ({
    redirect: parseRedirect(search.redirect),
  }),
  component: SignUp,
})

const EMPTY_VALUES: RegisterValues = {
  email: '',
  username: '',
  name: '',
  password: '',
}

function SignUp() {
  const navigate = useNavigate()
  const search = Route.useSearch()
  const formRef = useRef<HTMLFormElement>(null)
  const [values, setValues] = useState<RegisterValues>(EMPTY_VALUES)
  const [errors, setErrors] = useState<RegisterErrors>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  // Ref, bukan state: dua submit dalam satu tick belum melihat state baru.
  const submittingRef = useRef(false)
  // Naik tiap kali submit menghasilkan error field, memicu fokus ke field
  // pertama yang salah (tidak berulang saat pengguna mengetik).
  const [focusRequest, setFocusRequest] = useState(0)

  useEffect(() => {
    if (focusRequest === 0) return

    formRef.current
      ?.querySelector<HTMLElement>('[aria-invalid="true"]')
      ?.focus()
  }, [focusRequest])

  function setField(field: RegisterField, value: string) {
    setValues((current) => ({ ...current, [field]: value }))
    setErrors((current) => ({ ...current, [field]: undefined }))
  }

  function showFieldErrors(next: RegisterErrors) {
    setErrors(next)
    setFocusRequest((current) => current + 1)
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (submittingRef.current) return

    const payload = normalizeRegisterValues(values)
    const invalid = validateRegister(payload)

    setFormError(null)

    if (Object.keys(invalid).length > 0) {
      showFieldErrors(invalid)

      return
    }

    setErrors({})
    submittingRef.current = true
    setIsSubmitting(true)

    const result = await registerAction(payload)

    if (!result.ok) {
      const failure = mapRegisterFailure(result.error, result.message)

      submittingRef.current = false
      setIsSubmitting(false)
      setFormError(failure.form ?? null)
      showFieldErrors(failure.fields)

      return
    }

    // Tombol tetap terkunci sampai layar berpindah.
    await navigate({ href: search.redirect ?? '/' })
  }

  const isIncomplete = Object.values(values).some((value) => !value.trim())

  return (
    <AuthLayout
      description="Catat pemasukan dan pengeluaran, lihat batas harianmu."
      switchLink={
        <AuthSwitchLink redirect={search.redirect} to="/sign-in">
          Masuk
        </AuthSwitchLink>
      }
      switchPrompt="Sudah punya akun?"
      title="Buat akun"
    >
      <form
        className="flex flex-col gap-5"
        noValidate
        ref={formRef}
        onSubmit={handleSubmit}
      >
        <TextField
          autoCapitalize="none"
          autoComplete="email"
          autoCorrect="off"
          data-testid="email-input"
          error={errors.email}
          inputMode="email"
          label="Email"
          maxLength={EMAIL_MAX_LENGTH}
          name="email"
          spellCheck={false}
          type="email"
          value={values.email}
          onChange={(event) => setField('email', event.target.value)}
        />

        <TextField
          autoCapitalize="none"
          autoComplete="username"
          autoCorrect="off"
          data-testid="username-input"
          error={errors.username}
          hint={USERNAME_HINT}
          label="Username"
          maxLength={USERNAME_MAX_LENGTH}
          name="username"
          spellCheck={false}
          type="text"
          value={values.username}
          onChange={(event) =>
            setField('username', event.target.value.toLowerCase())
          }
        />

        <TextField
          autoComplete="name"
          data-testid="name-input"
          error={errors.name}
          label="Nama"
          maxLength={NAME_MAX_LENGTH}
          name="name"
          type="text"
          value={values.name}
          onChange={(event) => setField('name', event.target.value)}
        />

        <PasswordField
          autoComplete="new-password"
          data-testid="password-input"
          error={errors.password}
          hint={`Minimal ${PASSWORD_MIN_LENGTH} karakter.`}
          label="Kata sandi"
          maxLength={PASSWORD_MAX_LENGTH}
          name="password"
          value={values.password}
          onChange={(event) => setField('password', event.target.value)}
        />

        {formError ? (
          <p className="text-sm text-red-600" role="alert">
            {formError}
          </p>
        ) : null}

        <Button
          data-testid="submit-button"
          disabled={isIncomplete}
          fullWidth
          loading={isSubmitting}
          loadingText="Memproses..."
          type="submit"
        >
          Daftar
        </Button>
      </form>
    </AuthLayout>
  )
}
