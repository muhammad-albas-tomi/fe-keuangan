import type { LocalDate } from './transaction'

// Kontrak §3 sprint3 (F08, K-S3-4, K-S3-6, A-S3-5). Jangan ubah tanpa mengubah kontrak BE.
// Jadwal dihitung BE; FE tidak menghitung kemunculan.
export type RecurringFrequency = 'daily' | 'weekly' | 'monthly'

// Transfer tidak didukung (K-S3-4a).
export type RecurringType = 'expense' | 'income'

// POST /recurring
export type RecurringRuleInput = {
  name: string // di-trim, 1–50
  // Tidak bisa diubah lewat PATCH (`recurringTypeImmutable`).
  type: RecurringType
  accountId: string
  // Expense: wajib, kategori milik pengguna. Income: null (D-29).
  categoryId: string | null
  amount: number // 1..MAX_SAFE_INTEGER
  note: string | null // ≤ 200, di-trim, '' → null
  frequency: RecurringFrequency
  // weekly: wajib 1..7 (1 = Senin, ISO). Selain itu null.
  dayOfWeek: number | null
  // monthly: wajib 1..31 (bulan pendek → hari terakhir, F08-5). Selain itu null.
  dayOfMonth: number | null
  // ≥ hari ini saat ditulis (`startOnInPast`).
  startOn: LocalDate
}

export type RecurringRuleDto = RecurringRuleInput & {
  id: string
  // Jatuh tempo berikutnya; null bila dijeda.
  nextRunOn: LocalDate | null
  // Jatuh tempo terakhir yang diproses worker.
  lastRunOn: LocalDate | null
  pausedAt: string | null
  // Kode error kemunculan terakhir yang gagal dibuat; null bila tidak ada.
  lastError: string | null
  createdAt: string
  updatedAt: string
}

// PATCH /recurring/:id. Hanya berlaku ke depan (F08-4).
export type RecurringRuleUpdateInput = Partial<
  Omit<RecurringRuleInput, 'type'>
> & {
  // true: dijeda (`nextRunOn = null`). false: lanjut tanpa membuat kemunculan
  // yang terlewat.
  paused?: boolean
}

// GET /recurring `status`, default `all`.
export type RecurringStatus = 'active' | 'paused' | 'all'

export type RecurringOrderBy = 'createdAt' | 'name' | 'nextRunOn'

// GET /recurring
export type RecurringListParams = {
  status?: RecurringStatus
  isPaginate?: boolean
  page?: number
  limit?: number
  orderBy?: `${RecurringOrderBy}:${'ASC' | 'DESC'}`
}

// GET /recurring/upcoming: satu butir per aturan aktif, urut `dueOn` lalu `name`.
export type RecurringUpcomingDto = {
  ruleId: string
  name: string
  type: RecurringType
  amount: number
  accountId: string
  categoryId: string | null
  dueOn: LocalDate
  // 0 = hari ini.
  daysUntil: number
  // Expense dengan kategori `kind = fixed`.
  isFixedBill: boolean
  // isFixedBill && daysUntil ≤ 2 (F08-3).
  remind: boolean
}

export type RecurringUpcomingParams = {
  days?: number // 1–31, default 7
}
