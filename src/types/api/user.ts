import type { LocalDate } from './transaction'

// Kontrak §2.2 sprint1-breakdown (D-25) dan §5 sprint3 (D-06). Jangan ubah
// tanpa mengubah kontrak BE.

// Zona waktu baru yang berlaku mulai `effectiveOn` (besok menurut zona saat ini).
export type PendingTimezone = { timezone: string; effectiveOn: LocalDate }

export type UserDto = {
  id: string
  email: string
  username: string // lowercase, 3–30 [a-z0-9_.], unik (D-25)
  name: string
  timezone: string // IANA, default 'Asia/Jakarta'
  periodStartDay: number // 1..31, default 1 (D-06)
  // Sprint 3. Opsional: sesi/cache offline dari sebelum S3 tidak membawanya.
  pendingTimezone?: PendingTimezone | null
  createdAt: string
}
