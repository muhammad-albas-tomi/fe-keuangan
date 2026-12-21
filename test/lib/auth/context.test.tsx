import { act, render, screen } from '@testing-library/react'

import { AuthProvider, useAuth } from '#/lib/auth/context'
import { authStore, defaultInitState } from '#/lib/auth/store'

import { makeSession } from './fixtures'

function Probe() {
  const status = useAuth((state) => state.status)
  const username = useAuth((state) => state.user?.username)

  return (
    <p>
      <span data-testid="status">{status}</span>
      <span data-testid="username">{username ?? '-'}</span>
    </p>
  )
}

describe('lib/auth/context', () => {
  beforeEach(() => {
    authStore.setState(defaultInitState)
  })

  it('useAuth membaca store sesi dan ikut berubah', () => {
    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    )

    expect(screen.getByTestId('status')).toHaveTextContent('unknown')

    act(() => {
      authStore.getState().setSession(makeSession('access'))
    })

    expect(screen.getByTestId('status')).toHaveTextContent('authenticated')
    expect(screen.getByTestId('username')).toHaveTextContent('budi')
  })

  it('useAuth tanpa provider melempar error', () => {
    const consoleError = jest
      .spyOn(console, 'error')
      .mockImplementation(() => undefined)

    expect(() => render(<Probe />)).toThrow(
      'useAuth must be used within an AuthProvider',
    )

    consoleError.mockRestore()
  })
})
