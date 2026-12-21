import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useRef, useState } from 'react'

import { Button, TextField } from '#/components/ui'
import { noticeClass } from '#/components/ui/cx'
import { NETWORK_ERROR_MESSAGE, loginAction } from '#/lib/auth'

import { AuthLayout, AuthSwitchLink } from './-components/auth-layout'
import { PasswordField } from './-components/password-field'
import { parseRedirect } from './-components/redirect'
import { EMAIL_MAX_LENGTH, PASSWORD_MAX_LENGTH } from './-components/validation'

type SignInSearch = {
  /** Path internal tujuan setelah masuk. */
  redirect?: string
  /** Diisi guard bila refresh gagal karena jaringan. */
  offline?: 1
  /** Diisi layar profil setelah akun dihapus. */
  deleted?: 1
  /** Diisi layar kunci setelah PIN salah 5×; data lokal dipertahankan. */
  pinLocked?: 1
}

export const ACCOUNT_DELETED_MESSAGE =
  'Akunmu sudah dihapus. Semua datamu telah dihapus dari server dan perangkat ini.'

export const PIN_LOCKED_MESSAGE =
  'PIN salah terlalu sering, jadi kamu dikeluarkan. Masuk lagi dengan kata sandi. Datamu di perangkat ini tetap tersimpan.'

export const Route = createFileRoute('/(auth)/sign-in')({
  validateSearch: (search: Record<string, unknown>): SignInSearch => ({
    redirect: parseRedirect(search.redirect),
    offline: search.offline === 1 || search.offline === '1' ? 1 : undefined,
    deleted: search.deleted === 1 || search.deleted === '1' ? 1 : undefined,
    pinLocked:
      search.pinLocked === 1 || search.pinLocked === '1' ? 1 : undefined,
  }),
  component: SignIn,
})

function SignIn() {
  const navigate = useNavigate()
  const search = Route.useSearch()
  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  // Ref, bukan state: dua submit dalam satu tick belum melihat state baru.
  const submittingRef = useRef(false)

  const notice = search.deleted
    ? ACCOUNT_DELETED_MESSAGE
    : search.pinLocked
      ? PIN_LOCKED_MESSAGE
      : search.offline
        ? NETWORK_ERROR_MESSAGE
        : null

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (submittingRef.current) return

    setError(null)
    submittingRef.current = true
    setIsSubmitting(true)

    const result = await loginAction({
      identifier: identifier.trim(),
      password,
    })

    if (!result.ok) {
      submittingRef.current = false
      setIsSubmitting(false)
      setError(result.message)

      return
    }

    // Tombol tetap terkunci sampai layar berpindah.
    await navigate({ href: search.redirect ?? '/' })
  }

  return (
    <AuthLayout
      description="Masuk untuk melanjutkan mencatat keuanganmu."
      switchLink={
        <AuthSwitchLink redirect={search.redirect} to="/sign-up">
          Daftar
        </AuthSwitchLink>
      }
      switchPrompt="Belum punya akun?"
      title="Masuk"
    >
      {notice ? (
        <p className={`mb-6 ${noticeClass}`} role="status">
          {notice}
        </p>
      ) : null}

      <form className="flex flex-col gap-5" noValidate onSubmit={handleSubmit}>
        <TextField
          autoCapitalize="none"
          autoComplete="username"
          autoCorrect="off"
          data-testid="identifier-input"
          inputMode="email"
          label="Email atau username"
          maxLength={EMAIL_MAX_LENGTH}
          name="identifier"
          spellCheck={false}
          type="text"
          value={identifier}
          onChange={(event) => setIdentifier(event.target.value)}
        />

        <PasswordField
          autoComplete="current-password"
          data-testid="password-input"
          label="Kata sandi"
          maxLength={PASSWORD_MAX_LENGTH}
          name="password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />

        {error ? (
          <p className="text-sm text-danger" role="alert">
            {error}
          </p>
        ) : null}

        <Button
          data-testid="submit-button"
          disabled={!identifier.trim() || !password}
          fullWidth
          loading={isSubmitting}
          loadingText="Memproses..."
          type="submit"
        >
          Masuk
        </Button>
      </form>
    </AuthLayout>
  )
}
