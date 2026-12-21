import { decodeJWT, isTokenExpired } from '#/lib/auth/jwt'
import type { JWTPayload } from '#/lib/auth/jwt'

function makeToken(payload: Partial<JWTPayload> & Record<string, unknown>) {
  const header = btoa(JSON.stringify({ alg: 'HS256' }))
  const body = btoa(JSON.stringify(payload))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')

  return `${header}.${body}.signature`
}

describe('lib/auth/jwt', () => {
  const futureExp = Math.floor(Date.now() / 1000) + 3600
  const pastExp = Math.floor(Date.now() / 1000) - 3600

  it('decodeJWT mengekstrak payload dari token', () => {
    const token = makeToken({
      id: 1,
      username: 'budi',
      role: 'superadmin',
      regionId: 2,
      iat: 1,
      exp: futureExp,
      iss: 'test',
    })

    expect(decodeJWT(token)).toMatchObject({
      id: 1,
      username: 'budi',
      role: 'superadmin',
      exp: futureExp,
    })
  })

  it('decodeJWT mengembalikan null untuk token rusak', () => {
    expect(decodeJWT('bukan-jwt')).toBeNull()
    expect(decodeJWT('tanpa-payload.')).toBeNull()
    expect(decodeJWT('a.@b.c')).toBeNull()
  })

  it('isTokenExpired true untuk token kedaluwarsa atau rusak', () => {
    expect(isTokenExpired(makeToken({ exp: pastExp }))).toBe(true)
    expect(isTokenExpired('rusak')).toBe(true)
  })

  it('isTokenExpired false untuk token yang masih berlaku', () => {
    expect(isTokenExpired(makeToken({ exp: futureExp }))).toBe(false)
  })
})
