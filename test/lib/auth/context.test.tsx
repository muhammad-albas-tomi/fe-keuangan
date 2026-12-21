import { render, screen } from '@testing-library/react'

import { authConfig } from '#/config/auth'
import { AuthProvider, useAuth } from '#/lib/auth/context'
import { authStore, defaultInitState } from '#/lib/auth/store'
import { setAuthCookie, clearAuthCookie } from '#/lib/auth/cookies'

function Probe() {
  const accessToken = useAuth((state) => state.accessToken)
  const userRole = useAuth((state) => state.userRole)

  return (
    <div>
      <span data-testid="token">{accessToken ?? 'kosong'}</span>
      <span data-testid="role">{userRole ?? 'tanpa-role'}</span>
    </div>
  )
}

describe('lib/auth/context', () => {
  beforeEach(() => {
    authStore.getState().clearAll()
    document.cookie = `${authConfig.cookie.name}=; path=/; max-age=0`
  })

  it('useAuth membaca state dari store via provider', () => {
    authStore.getState().setAccessToken('dari-store')

    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    )

    expect(screen.getByTestId('token')).toHaveTextContent('dari-store')
    expect(screen.getByTestId('role')).toHaveTextContent('tanpa-role')
  })

  it('AuthProvider menginisialisasi store dari cookie saat mount', () => {
    setAuthCookie({
      data: {
        ...defaultInitState,
        accessToken: 'dari-cookie',
        refreshToken: 'refresh-cookie',
        userRole: 'operator',
      },
    })

    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    )

    expect(screen.getByTestId('token')).toHaveTextContent('dari-cookie')
    expect(screen.getByTestId('role')).toHaveTextContent('operator')
    expect(authStore.getState().accessToken).toBe('dari-cookie')

    clearAuthCookie()
  })

  it('AuthProvider tidak menimpa state store bila cookie tidak ada', () => {
    authStore.getState().setAccessToken('sudah-ada')

    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    )

    expect(screen.getByTestId('token')).toHaveTextContent('sudah-ada')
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
