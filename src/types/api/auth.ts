// Kontrak §2.2 sprint1-breakdown (D-18, D-25). Jangan ubah tanpa mengubah kontrak BE.
import type { UserDto } from './user'

export type AuthSessionDto = {
  accessToken: string
  expiresIn: number
  user: UserDto
}
