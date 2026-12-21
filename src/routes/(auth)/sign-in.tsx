import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'

import { NETWORK_ERROR_MESSAGE, loginAction } from '#/lib/auth'

type SignInSearch = {
  /** Path internal tujuan setelah masuk. */
  redirect?: string
  /** Diisi guard bila refresh gagal karena jaringan. */
  offline?: 1
}

export const Route = createFileRoute('/(auth)/sign-in')({
  validateSearch: (search: Record<string, unknown>): SignInSearch => ({
    // Hanya path internal, cegah open redirect (`//host`, `/\host`).
    redirect:
      typeof search.redirect === 'string' &&
      /^\/(?![/\\])/.test(search.redirect)
        ? search.redirect
        : undefined,
    offline: search.offline === 1 || search.offline === '1' ? 1 : undefined,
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

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    setIsSubmitting(true)

    const result = await loginAction({ identifier, password })

    setIsSubmitting(false)

    if (!result.ok) {
      setError(result.message)

      return
    }

    await navigate({ href: search.redirect ?? '/' })
  }

  return (
    <div className="flex min-h-screen items-center justify-center p-8">
      <form
        className="w-full max-w-sm space-y-4 rounded-lg border p-6"
        onSubmit={handleSubmit}
      >
        <h1 className="text-xl font-semibold">Sign In</h1>

        {search.offline ? (
          <p className="text-sm text-amber-700" role="status">
            {NETWORK_ERROR_MESSAGE}
          </p>
        ) : null}

        <label className="block space-y-1">
          <span className="text-sm">Email atau username</span>
          <input
            autoComplete="username"
            className="w-full rounded border px-3 py-2"
            data-testid="identifier-input"
            name="identifier"
            type="text"
            value={identifier}
            onChange={(event) => setIdentifier(event.target.value)}
          />
        </label>

        <label className="block space-y-1">
          <span className="text-sm">Password</span>
          <input
            autoComplete="current-password"
            className="w-full rounded border px-3 py-2"
            data-testid="password-input"
            name="password"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>

        {error ? (
          <p className="text-sm text-red-600" role="alert">
            {error}
          </p>
        ) : null}

        <button
          className="w-full rounded bg-black px-3 py-2 text-white disabled:opacity-50"
          data-testid="submit-button"
          disabled={isSubmitting || !identifier || !password}
          type="submit"
        >
          {isSubmitting ? 'Signing in...' : 'Sign In'}
        </button>
      </form>
    </div>
  )
}
