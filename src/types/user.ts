export interface UserResponse {
  id: number
  createdAt: string
  username: string | null
  email: string | null
  fullName: string | null
  nrp: string | null
  role: string | null
  isActive: boolean | null
  region: {
    id: number
    name: string | null
  } | null
}
