import {
  clearAuthCookie,
  createClientCookie,
  getAuthCookie,
  setAuthCookie,
} from '#/lib/auth/cookies'
import { defaultInitState } from '#/lib/auth/store'
import type { AuthCookie } from '#/lib/auth/cookies'

describe('lib/auth/cookies', () => {
  beforeEach(() => {
    document.cookie = 'uji_cookie=; path=/; max-age=0'
    document.cookie = 'rusak=; path=/; max-age=0'
  })

  it('set menyimpan JSON Base64 dan get membacanya kembali', () => {
    const cookie = createClientCookie<{ angka: number }>('uji_cookie')

    cookie.set({ angka: 42 })

    expect(document.cookie).toContain('uji_cookie=')
    expect(cookie.get()).toEqual({ angka: 42 })
  })

  it('get mengembalikan undefined bila cookie tidak ada', () => {
    const cookie = createClientCookie('tidak_ada')

    expect(cookie.get()).toBeUndefined()
  })

  it('get mengembalikan undefined bila nilai cookie rusak', () => {
    document.cookie = 'rusak=%%%nilai-tidak-valid;;;'

    const cookie = createClientCookie('rusak')

    expect(cookie.get()).toBeUndefined()
  })

  it('remove menghapus cookie', () => {
    const cookie = createClientCookie('hapus_saya')

    cookie.set({ a: 1 })
    expect(cookie.get()).toEqual({ a: 1 })

    cookie.remove()
    expect(cookie.get()).toBeUndefined()
  })

  it('opsi kustom (path, maxAge, sameSite, secure) diterapkan', () => {
    const cookie = createClientCookie('dengan_opsi', {
      path: '/',
      maxAge: 60,
      sameSite: 'strict',
      secure: false,
    })

    cookie.set({ a: 1 })

    expect(document.cookie).toContain('dengan_opsi=')
    expect(cookie.get()).toEqual({ a: 1 })
  })

  it('helper auth cookie menyimpan sesi AuthStoreState', () => {
    const data = {
      ...defaultInitState,
      accessToken: 'access',
      refreshToken: 'refresh',
      userRole: 'superadmin' as const,
    }

    setAuthCookie({ data })

    expect(getAuthCookie()?.data).toMatchObject({
      accessToken: 'access',
      refreshToken: 'refresh',
      userRole: 'superadmin',
    })

    clearAuthCookie()

    expect(getAuthCookie()).toBeUndefined()
  })

  it('AuthCookie bertipe Response<AuthStoreState>', () => {
    const cookie: AuthCookie = { data: defaultInitState }

    expect(cookie.data.accessToken).toBeNull()
  })
})
