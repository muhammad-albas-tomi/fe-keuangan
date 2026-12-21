import { authStore, createAuthStore, defaultInitState } from '#/lib/auth/store'

describe('lib/auth/store', () => {
  it('state awal kosong (belum terautentikasi)', () => {
    const store = createAuthStore()

    expect(store.getState()).toMatchObject({
      accessToken: null,
      refreshToken: null,
      is2Fa: false,
      isSetupCompleted: false,
      tempToken: null,
      userRole: null,
      userRegionId: null,
    })
    expect(defaultInitState.accessToken).toBeNull()
  })

  it('bisa diinisialisasi dengan token yang sudah ada', () => {
    const store = createAuthStore({
      ...defaultInitState,
      accessToken: 'access',
      refreshToken: 'refresh',
    })

    expect(store.getState().accessToken).toBe('access')
    expect(store.getState().refreshToken).toBe('refresh')
  })

  it('setAccessToken dan clearAccessToken', () => {
    const store = createAuthStore()

    store.getState().setAccessToken('token')
    expect(store.getState().accessToken).toBe('token')

    store.getState().clearAccessToken()
    expect(store.getState().accessToken).toBeNull()
  })

  it('setRefreshToken dan clearRefreshToken', () => {
    const store = createAuthStore()

    store.getState().setRefreshToken('refresh')
    expect(store.getState().refreshToken).toBe('refresh')

    store.getState().clearRefreshToken()
    expect(store.getState().refreshToken).toBeNull()
  })

  it('setTwoFactorEnabled dan setIsSetupCompleted', () => {
    const store = createAuthStore()

    store.getState().setTwoFactorEnabled(true)
    expect(store.getState().is2Fa).toBe(true)

    store.getState().setIsSetupCompleted(true)
    expect(store.getState().isSetupCompleted).toBe(true)
  })

  it('clearAll mengosongkan token dan status 2FA', () => {
    const store = createAuthStore({
      ...defaultInitState,
      accessToken: 'access',
      refreshToken: 'refresh',
      is2Fa: true,
    })

    store.getState().clearAll()

    expect(store.getState()).toMatchObject({
      accessToken: null,
      refreshToken: null,
      is2Fa: false,
    })
  })

  it('authStore adalah singleton yang bisa dipakai di luar React', () => {
    authStore.getState().setAccessToken('global')

    expect(authStore.getState().accessToken).toBe('global')

    authStore.getState().clearAll()
    expect(authStore.getState().accessToken).toBeNull()
  })
})
