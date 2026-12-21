// Kontrak §2.2 sprint1-breakdown (D-25). Jangan ubah tanpa mengubah kontrak BE.
export type UserDto = {
  id: string
  email: string
  username: string // lowercase, 3–30 [a-z0-9_.], unik (D-25)
  name: string
  timezone: string // IANA, default 'Asia/Jakarta'
  periodStartDay: number // 1..31, default 1 (D-06)
  createdAt: string
}
