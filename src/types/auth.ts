import type { Response } from './response'

export type UserRole = 'superadmin' | 'operator'

export type LoginResponse = Response<{
  is2Fa: boolean
  isSetupCompleted: boolean
  tempToken: string | null
  accessToken: string | null
  refreshToken: string | null
}>

export type TokenResponse = Response<{
  accessToken: string
  refreshToken: string
}>
