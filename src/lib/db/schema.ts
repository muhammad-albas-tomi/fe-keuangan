import type { DBSchema, IDBPDatabase } from 'idb'

import type { AccountDto } from '#/types/api/account'
import type { CategoryDto, CategoryKind } from '#/types/api/category'

export const DB_NAME = 'batas-harian'
// Semua store Sprint 1 dibuat di v1 agar subtask paralel tidak saling menaikkan
// versi. Perubahan skema berikutnya menambah blok `if (oldVersion < N)`.
export const DB_VERSION = 1

// D-17: entitas yang disinkron lewat antrean. Transaksi diisi di Sprint 2.
export type OutboxEntity = 'transaction'

// Status per operasi yang dibalas server (D-17).
export type OutboxResultStatus =
  'created' | 'updated' | 'deleted' | 'duplicate' | 'conflict' | 'rejected'

// `pending`: menunggu dikirim. `sending`: sedang dalam push.
export type OutboxStatus = 'pending' | 'sending' | OutboxResultStatus

export type OutboxPayload =
  | { data: Record<string, unknown>; deleted?: never }
  | { deleted: true; data?: never }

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
  kv: { key: string; value: unknown }
}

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
}
