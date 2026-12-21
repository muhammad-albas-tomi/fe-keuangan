import { authConfig } from '#/config/auth'

describe('config/auth', () => {
  it('memakai nama cookie yang sama dengan e-boss-fe', () => {
    expect(authConfig.cookie.name).toBe('e_boss_auth_token')
  })

  it('jatuh ke nama bawaan bila env tidak diisi', async () => {
    jest.resetModules()

    jest.doMock('#/config/env', () => ({
      env: { AUTH_COOKIES_NAME: '' },
    }))

    const { authConfig: freshConfig } = await import('#/config/auth')

    expect(freshConfig.cookie.name).toBe('auth_token')

    jest.dontMock('#/config/env')
  })
})
