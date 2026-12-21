import { AxiosError } from 'axios'

import {
  authHttp,
  clearSession,
  loginAction,
  refreshTokenAction,
  signOutAction,
  updateSession,
} from '#/lib/auth'
import {
  clearAuthCookie,
  getAuthCookie,
  setAuthCookie,
} from '#/lib/auth/cookies'
import { authStore, defaultInitState } from '#/lib/auth/store'

jest.mock('#/lib/auth/cookies', () => ({
  getAuthCookie: jest.fn(),
  setAuthCookie: jest.fn(),
  clearAuthCookie: jest.fn(),
}))

const mockGetAuthCookie = getAuthCookie as jest.Mock
const mockSetAuthCookie = setAuthCookie as jest.Mock
const mockClearAuthCookie = clearAuthCookie as jest.Mock

function makeToken(payload: Record<string, unknown>) {
  return `${btoa(JSON.stringify({ alg: 'HS256' }))}.${btoa(
    JSON.stringify(payload),
  )}.sig`
}

const loginPayload = {
  is2Fa: false,
  isSetupCompleted: true,
  tempToken: null,
  accessToken: makeToken({ role: 'superadmin', regionId: 3 }),
  refreshToken: 'refresh-token',
}

describe('lib/auth actions', () => {
  const postSpy = jest.spyOn(authHttp, 'post')

  beforeEach(() => {
    jest.clearAllMocks()
  })

  describe('clearSession / updateSession', () => {
    it('clearSession memanggil clearAuthCookie', async () => {
      await clearSession()

      expect(mockClearAuthCookie).toHaveBeenCalledTimes(1)
    })

    it('updateSession menyimpan state ke cookie', async () => {
      await updateSession(defaultInitState)

      expect(mockSetAuthCookie).toHaveBeenCalledWith({
        data: defaultInitState,
      })
    })
  })

  describe('loginAction', () => {
    it('sukses: menyimpan sesi termasuk data user hasil decode JWT', async () => {
      postSpy.mockResolvedValueOnce({ data: { data: loginPayload } })

      const result = await loginAction({
        username: 'budi',
        password: 'rahasia',
      })

      expect(postSpy).toHaveBeenCalledWith('/auths/login', {
        username: 'budi',
        password: 'rahasia',
      })
      expect(result.ok).toBe(true)
      expect(result.data).toMatchObject({
        accessToken: loginPayload.accessToken,
        refreshToken: 'refresh-token',
        userRole: 'superadmin',
        userRegionId: 3,
      })
      expect(mockSetAuthCookie).toHaveBeenCalledWith({ data: result.data })
    })

    it('gagal axios: mengembalikan pesan terlokalisasi', async () => {
      postSpy.mockRejectedValueOnce(
        new AxiosError(
          'Unauthorized',
          AxiosError.ERR_BAD_REQUEST,
          undefined,
          undefined,
          {
            status: 401,
            statusText: 'Unauthorized',
            headers: {},
            config: {} as never,
            data: {
              type: 'unauthorized',
              errors: [
                { attr: null, detail: 'Ups', code: 'INVALID_CREDENTIAL' },
              ],
              timestamp: '2026-10-24T00:00:00.000Z',
            },
          } as never,
        ),
      )

      const result = await loginAction({ username: 'budi', password: 'x' })

      expect(result.ok).toBe(false)
      expect(result.message).toEqual(['Kredensial tidak valid.'])
      expect(result.data).toBeNull()
      expect(mockSetAuthCookie).not.toHaveBeenCalled()
    })

    it('gagal non-axios: message null', async () => {
      postSpy.mockRejectedValueOnce(new Error('kabel lepas'))

      const result = await loginAction({ username: 'budi', password: 'x' })

      expect(result.ok).toBe(false)
      expect(result.message).toBeNull()
    })
  })

  describe('refreshTokenAction', () => {
    it('tanpa cookie: gagal dengan pesan sesi', async () => {
      mockGetAuthCookie.mockReturnValueOnce(undefined)

      const result = await refreshTokenAction()

      expect(result).toEqual({
        ok: false,
        message: 'Sesi tidak ditemukan',
        data: null,
      })
      expect(postSpy).not.toHaveBeenCalled()
    })

    it('sukses: token baru disimpan dan tempToken dikosongkan', async () => {
      const oldRefresh = 'refresh-lama'

      mockGetAuthCookie.mockReturnValueOnce({
        data: { ...defaultInitState, refreshToken: oldRefresh },
      })
      postSpy.mockResolvedValueOnce({
        data: {
          data: {
            accessToken: makeToken({ role: 'operator', regionId: null }),
            refreshToken: 'refresh-baru',
          },
        },
      })

      const result = await refreshTokenAction()

      expect(postSpy).toHaveBeenCalledWith('/auths/refresh', {
        refreshToken: oldRefresh,
      })
      expect(result.ok).toBe(true)
      expect(result.data).toMatchObject({
        accessToken: expect.any(String),
        refreshToken: 'refresh-baru',
        tempToken: null,
        userRole: 'operator',
        userRegionId: null,
      })
    })

    it('gagal axios: mengembalikan pesan terlokalisasi', async () => {
      mockGetAuthCookie.mockReturnValueOnce({
        data: { ...defaultInitState, refreshToken: 'refresh-lama' },
      })
      postSpy.mockRejectedValueOnce(
        new AxiosError(
          'Unauthorized',
          AxiosError.ERR_BAD_REQUEST,
          undefined,
          undefined,
          {
            status: 401,
            statusText: 'Unauthorized',
            headers: {},
            config: {} as never,
            data: {
              type: 'unauthorized',
              errors: [
                { attr: null, detail: null, code: 'INVALID_REFRESH_TOKEN' },
              ],
              timestamp: '2026-10-24T00:00:00.000Z',
            },
          } as never,
        ),
      )

      const result = await refreshTokenAction()

      expect(result.ok).toBe(false)
      expect(result.message).toEqual([
        'Refresh token tidak valid atau sudah kedaluwarsa.',
      ])
    })
  })

  describe('signOutAction', () => {
    it('tanpa cookie: gagal dengan pesan sesi', async () => {
      mockGetAuthCookie.mockReturnValueOnce(undefined)

      const result = await signOutAction()

      expect(result).toEqual({
        ok: false,
        message: 'Sesi tidak ditemukan',
        data: null,
      })
      expect(postSpy).not.toHaveBeenCalled()
    })

    it('sukses: logout ke server lalu hapus cookie', async () => {
      mockGetAuthCookie.mockReturnValueOnce({
        data: { ...defaultInitState, refreshToken: 'refresh' },
      })
      postSpy.mockResolvedValueOnce({ data: {} })

      const result = await signOutAction()

      expect(postSpy).toHaveBeenCalledWith('/auths/logout', {
        refreshToken: 'refresh',
      })
      expect(result.ok).toBe(true)
      expect(mockClearAuthCookie).toHaveBeenCalledTimes(1)
    })

    it('request logout gagal tetap menghapus cookie lokal', async () => {
      mockGetAuthCookie.mockReturnValueOnce({
        data: { ...defaultInitState, refreshToken: 'refresh' },
      })
      postSpy.mockRejectedValueOnce(new Error('server mati'))

      const result = await signOutAction()

      expect(result.ok).toBe(true)
      expect(mockClearAuthCookie).toHaveBeenCalledTimes(1)
    })
  })

  it('authStore tetap utuh sebagai ekspor pendamping', () => {
    authStore.getState().setAccessToken('x')
    expect(authStore.getState().accessToken).toBe('x')
    authStore.getState().clearAll()
  })
})
