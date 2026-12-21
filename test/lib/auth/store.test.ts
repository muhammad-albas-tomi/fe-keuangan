import { createAuthStore, defaultInitState } from '#/lib/auth/store'

import { makeSession } from './fixtures'

describe('lib/auth/store', () => {
  it('state awal: belum dicek, tanpa token dan pengguna', () => {
    expect(createAuthStore().getState()).toMatchObject({
      accessToken: null,
      expiresAt: null,
      user: null,
      status: 'unknown',
    })
  })

  it('setSession menghitung expiresAt dari expiresIn tanpa decode JWT', () => {
    const store = createAuthStore()
    const session = makeSession('access')

    store.getState().setSession(session, 1_000)

    expect(store.getState()).toMatchObject({
      accessToken: 'access',
      expiresAt: 1_000 + 900 * 1000,
      user: session.user,
      status: 'authenticated',
    })
  })

  it('clear mengosongkan token dan pengguna dengan status yang diminta', () => {
    const store = createAuthStore()

    store.getState().setSession(makeSession('access'))
    store.getState().clear('anonymous')

    expect(store.getState()).toMatchObject({
      ...defaultInitState,
      status: 'anonymous',
    })
  })

  it('markOffline membuang token tetapi mempertahankan pengguna', () => {
    const store = createAuthStore()
    const session = makeSession('access')

    store.getState().setSession(session)
    store.getState().markOffline()

    expect(store.getState()).toMatchObject({
      accessToken: null,
      expiresAt: null,
      user: session.user,
      status: 'offline',
    })
  })

  it('updateUser mengganti profil pengguna yang sama, mengabaikan pengguna lain', () => {
    const store = createAuthStore()
    const session = makeSession('access')

    store.getState().setSession(session)
    store.getState().updateUser({ ...session.user, name: 'Baru' })

    expect(store.getState().user?.name).toBe('Baru')
    expect(store.getState().accessToken).toBe('access')

    store.getState().updateUser({ ...session.user, id: 'lain', name: 'Lain' })
    expect(store.getState().user?.name).toBe('Baru')
  })
})
