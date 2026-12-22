import type { ErrorMeta, ListResponse, Response } from '#/types/response'

import type { TransactionDto, TransactionInput } from './transaction'

// Kontrak §3.2 dan §3.4 sprint2-breakdown (D-17, K-1..K-3).
export type SyncOperation =
  // `baseVersion: null` = buat baru.
  | {
      clientId: string
      id: string
      baseVersion: number | null
      data: TransactionInput
    }
  // `baseVersion` diabaikan server (hapus menang).
  | { clientId: string; id: string; baseVersion: number | null; deleted: true }

export type SyncStatus =
  'created' | 'updated' | 'deleted' | 'duplicate' | 'conflict' | 'rejected'

export type SyncError = {
  code: string
  detail: string
  attr: string | null
  meta?: ErrorMeta
}

export type SyncResultDto = {
  clientId: string
  id: string
  status: SyncStatus
  // Baris server terkini, termasuk tombstone. null bila tidak ada baris.
  transaction: TransactionDto | null
  // Hanya untuk `rejected`.
  errors: SyncError[] | null
}

export type SyncPullMeta = { nextCursor: string; hasMore: boolean }

// POST /sync/transactions: 1–100 operasi.
export type SyncPushRequest = { operations: SyncOperation[] }
export type SyncPushResponse = Response<SyncResultDto[]>

// GET /sync/transactions?cursor=&limit= (1–500, bawaan 200).
export type SyncPullParams = { cursor?: string; limit?: number }
export type SyncPullResponse = ListResponse<TransactionDto, SyncPullMeta>
