import type { LocalDate } from './transaction'

// Kontrak §2 sprint3 (F07, D-01, D-02, D-05). Jangan ubah tanpa mengubah kontrak BE.

// `live`: hari ini, dihitung dari data server saat ini. `snapshot`: tanggal
// lampau, nilai persis dari snapshot harian (tidak dihitung ulang, F07-5).
export type DailyLimitSource = 'live' | 'snapshot'

export type DailyLimitStatus = 'green' | 'yellow' | 'red'

// GET /daily-limit?date=
export type DailyLimitDto = {
  date: LocalDate
  source: DailyLimitSource
  periodStart: LocalDate
  periodEnd: LocalDate
  // Hari periode.
  totalDays: number
  // N pada `date`, inklusif.
  daysLeft: number
  // F.
  flexibleFund: number
  // U_prev: pengeluaran fleksibel sebelum `date` (transaksi yang sudah tersinkron, A-S3-3).
  spentBeforeToday: number
  // s: pengeluaran fleksibel pada `date`.
  spentToday: number
  // B_h (D-01).
  limit: number
  // limit − spentToday; boleh negatif.
  remainingToday: number
  // F − U_prev − s; boleh negatif.
  remainingPeriod: number
  status: DailyLimitStatus
  // floor(F / totalDays) (D-05).
  initialPlan: number
  // limit − spentToday (D-05).
  carryOver: number
}

export type DailyLimitParams = {
  // Default hari ini menurut zona pengguna efektif. Masa depan: `dateInFuture`.
  date?: LocalDate
}
