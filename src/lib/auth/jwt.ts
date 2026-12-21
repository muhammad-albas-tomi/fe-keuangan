import type { UserRole } from '#/types/auth'

export interface JWTPayload {
  id: number
  username: string
  role: UserRole | null
  regionId: number | null
  iat: number
  exp: number
  iss: string
}

export function decodeJWT(token: string): JWTPayload | null {
  try {
    const base64Url = token.split('.')[1]

    if (!base64Url) return null

    const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/')
    const jsonPayload = atob(base64)

    return JSON.parse(jsonPayload) as JWTPayload
  } catch {
    return null
  }
}

export function isTokenExpired(token: string): boolean {
  const payload = decodeJWT(token)

  if (!payload) return true

  return Date.now() >= payload.exp * 1000
}
