import { api } from '#/lib/axios'
import type { UserDto } from '#/types/api/user'
import type { Response } from '#/types/response'

/** Body `PATCH /me` (§2.3 #6): hanya field yang berubah yang dikirim. */
export type UpdateProfileInput = Partial<
  Pick<UserDto, 'name' | 'username' | 'timezone' | 'periodStartDay'>
>

export const profileQueryKey: ['me'] = ['me']

export async function fetchProfile(): Promise<UserDto> {
  const response = await api.get<Response<UserDto>>('/me')

  return response.data.data
}

export async function updateProfile(
  input: UpdateProfileInput,
): Promise<UserDto> {
  const response = await api.patch<Response<UserDto>>('/me', input)

  return response.data.data
}
