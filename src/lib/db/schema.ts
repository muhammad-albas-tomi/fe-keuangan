import type { DBSchema, IDBPDatabase } from 'idb'

import type { AccountDto } from '#/types/api/account'
import type { CategoryDto, CategoryKind } from '#/types/api/category'
import type { GoalDto } from '#/types/api/goal'
import type { SyncStatus } from '#/types/api/sync'
import type { TransactionDto, TransactionInput } from '#/types/api/transaction'

export const DB_NAME = 'batas-harian'
// v1: store Sprint 1. v2: transaksi dan target (Sprint 2). Satu pemilik
// (S2-FE-1) agar subtask paralel tidak saling menaikkan versi. Perubahan
// berikutnya menambah blok `if (oldVersion < N)`.
export const DB_VERSION = 2

// D-17: entitas yang disinkron lewat antrean.
export type OutboxEntity = 'transaction'

// Status per operasi yang dibalas server (D-17).
export type OutboxResultStatus = SyncStatus

// `pending`: menunggu dikirim. `sending`: sedang dalam push.
export type OutboxStatus = 'pending' | 'sending' | OutboxResultStatus

export type OutboxPayload =
  { data: TransactionInput; deleted?: never } | { deleted: true; data?: never }

export type OutboxOperation = {
  clientId: string
  entity: OutboxEntity
  id: string
  // Versi server yang menjadi dasar edit. `null` untuk operasi buat baru.
  baseVersion: number | null
  status: OutboxStatus
  attempts: number
  lastError: string | null
  createdAt: string
} & OutboxPayload

export interface BatasHarianDB extends DBSchema {
  accounts: { key: string; value: AccountDto }
  categories: {
    key: string
    value: CategoryDto
    indexes: { kind: CategoryKind }
  }
  outbox: {
    key: string
    value: OutboxOperation
    indexes: { status: OutboxStatus; createdAt: string }
  }
  // Cermin server (termasuk tombstone). Overlay outbox diterapkan saat dibaca.
  transactions: {
    key: string
    value: TransactionDto
    indexes: {
      occurredOn: string
      accountId: string
      toAccountId: string
      categoryId: string
    }
  }
  goals: { key: string; value: GoalDto }
  kv: { key: string; value: unknown }
}

/** kv: `BudgetDto` periode berjalan terakhir (cache baca-saja, A-14). */
export const BUDGET_CURRENT_KEY = 'budget.current'

/** kv: kursor pull transaksi (`SyncPullMeta.nextCursor`). */
export const SYNC_CURSOR_KEY = 'sync.transactions.cursor'

/** kv: `true` setelah pull awal transaksi selesai sampai `hasMore: false`. */
export const SYNC_INITIAL_PULLED_KEY = 'sync.transactions.initialPulled'

/** kv: `true` bila pengguna menutup onboarding di perangkat ini (A-29). */
export const ONBOARDING_DISMISSED_KEY = 'onboarding.dismissed'

/** kv: `RecurringRuleDto[]` terakhir dari server (cache baca-saja, A-S3-4). */
export const RECURRING_LIST_KEY = 'recurring.list'

/** kv: `DailyLimitDto` terakhir dari `GET /daily-limit` (cache baca-saja). */
export const DAILY_LIMIT_SERVER_KEY = 'dailyLimit.server'

/** kv: `true` bila pengguna menutup spanduk "pasang aplikasi" di perangkat ini (NFR-PWA). */
export const PWA_INSTALL_DISMISSED_KEY = 'pwa.installDismissed'

/**
 * kv: `LocalDate` kunjungan pertama di perangkat ini. Spanduk pasang hanya
 * tampil pada kunjungan berulang, yaitu hari lokal setelah tanggal ini (NFR-PWA).
 */
export const PWA_FIRST_VISIT_KEY = 'pwa.firstVisitOn'

/**
 * kv: endpoint Web Push yang didaftarkan akun pemilik dari perangkat ini.
 * Ikut terhapus saat pemilik berganti atau keluar, jadi langganan peramban
 * yang endpoint-nya tidak sama dengan nilai ini bukan milik akun sesi (F10-2).
 */
export const PUSH_ENDPOINT_KEY = 'push.endpoint'

export function upgradeSchema(
  db: IDBPDatabase<BatasHarianDB>,
  oldVersion: number,
) {
  if (oldVersion < 1) {
    db.createObjectStore('accounts', { keyPath: 'id' })

    const categories = db.createObjectStore('categories', { keyPath: 'id' })
    categories.createIndex('kind', 'kind')

    const outbox = db.createObjectStore('outbox', { keyPath: 'clientId' })
    outbox.createIndex('status', 'status')
    outbox.createIndex('createdAt', 'createdAt')

    db.createObjectStore('kv')
  }

  if (oldVersion < 2) {
    const transactions = db.createObjectStore('transactions', {
      keyPath: 'id',
    })
    transactions.createIndex('occurredOn', 'occurredOn')
    transactions.createIndex('accountId', 'accountId')
    transactions.createIndex('toAccountId', 'toAccountId')
    transactions.createIndex('categoryId', 'categoryId')

    db.createObjectStore('goals', { keyPath: 'id' })
  }
}
