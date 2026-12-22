import type { CategoryKind } from './category'
import type { LocalDate } from './transaction'

// Kontrak §5–§6 sprint4 (F10, K-S4-7). Jangan ubah tanpa mengubah kontrak BE.
// Laporan dan ekspor hanya online (A-S4-4).

// GET /reports/periods: anggaran ber-`income`, terbaru dulu (maks 24).
export type ReportPeriodDto = {
  periodStart: LocalDate
  periodEnd: LocalDate
  isComplete: boolean
}

export type ReportCategoryExpense = {
  categoryId: string
  name: string
  kind: CategoryKind
  // Σ expense (bukan adjustment, bukan terhapus) di periode.
  amount: number
  // Jatah periode itu (hanya fleksibel); null bila tidak ada.
  allocated: number | null
}

// Hanya tanggal ≥ `trackingStartOn` dan < hari ini dalam periode.
export type ReportDayCounts = {
  green: number
  yellow: number
  red: number
  // Jumlah snapshot.
  tracked: number
  // Tanggal yang seharusnya dilacak tetapi tanpa snapshot.
  untracked: number
}

export type ReportSavings = {
  target: number
  // min(target, max(0, income − fixedTotal − flexibleSpent)); sementara bila
  // periode belum selesai (K-S4-7a).
  achieved: number
}

// GET /reports/monthly?periodStart=
export type MonthlyReportDto = {
  periodStart: LocalDate
  periodEnd: LocalDate
  totalDays: number
  // periodEnd < hari ini.
  isComplete: boolean
  // P.
  income: number
  // T.
  fixedTotal: number
  // S terkunci periode itu.
  savingsTarget: number
  // F.
  flexibleFund: number
  // U: belanja fleksibel periode (s/d hari ini bila belum selesai).
  flexibleSpent: number
  // Urut amount DESC, lalu name. Kategori diarsip tetap muncul bila ada belanja.
  expenseByCategory: ReportCategoryExpense[]
  days: ReportDayCounts
  savings: ReportSavings
}

export type MonthlyReportParams = {
  // Salah satu `periodStart` dari GET /reports/periods. Default: periode terbaru.
  periodStart?: LocalDate
}

// GET /exports/transactions.csv. Inklusif; default periode berjalan.
// `to` ≥ `from` dan rentang ≤ 366 hari (`dateRangeInvalid`).
export type TransactionsCsvParams = {
  from?: LocalDate
  to?: LocalDate
}
