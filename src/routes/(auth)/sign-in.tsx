import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'

import { loginAction } from '#/lib/auth'

export const Route = createFileRoute('/(auth)/sign-in')({
  component: SignIn,
})

function SignIn() {
  const navigate = useNavigate()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    setIsSubmitting(true)

    const result = await loginAction({ username, password })

    setIsSubmitting(false)

    if (!result.ok) {
      const message = Array.isArray(result.message)
        ? result.message.join('. ')
        : result.message

      setError(message ?? 'Terjadi kesalahan. Silakan coba lagi.')

      return
    }

    if (result.data?.is2Fa) {
      setError('Autentikasi dua faktor diperlukan untuk akun ini.')

      return
    }

    await navigate({ to: '/' })
  }

  return (
    <div className="flex min-h-screen items-center justify-center p-8">
      <form
        className="w-full max-w-sm space-y-4 rounded-lg border p-6"
        onSubmit={handleSubmit}
      >
        <h1 className="text-xl font-semibold">Sign In</h1>

        <label className="block space-y-1">
          <span className="text-sm">Username</span>
          <input
            className="w-full rounded border px-3 py-2"
            data-testid="username-input"
            name="username"
            type="text"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
          />
        </label>

        <label className="block space-y-1">
          <span className="text-sm">Password</span>
          <input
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
          disabled={isSubmitting || !username || !password}
          type="submit"
        >
          {isSubmitting ? 'Signing in...' : 'Sign In'}
        </button>
      </form>
    </div>
  )
}
