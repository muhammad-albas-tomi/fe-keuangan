import { api } from '#/lib/axios'
import { authStore } from '#/lib/auth/store'
import { notifyDataChanged } from '#/lib/db/changes'
import type { OutboxResult } from '#/lib/db/outbox'
import type { OutboxOperation } from '#/lib/db/schema'
import { getErrorItemMessage } from '#/lib/errors/map'
import type {
  SyncOperation,
  SyncPullParams,
  SyncPullResponse,
  SyncPushRequest,
  SyncPushResponse,
  SyncResultDto,
} from '#/types/api/sync'
import type { TransactionInput } from '#/types/api/transaction'

import { upsertTransactions } from './mirror'

const SYNC_PATH = '/sync/transactions'

/**
 * Sesi berubah (keluar, ganti pengguna, refresh ditolak) selagi request
 * berjalan. Balasan dibuang: IndexedDB sudah dikosongkan atau milik pengguna
 * lain, dan tidak boleh diisi data pengguna sebelumnya.
 */
export class SessionChangedError extends Error {
  constructor() {
    super('Sesi berubah selama sinkron berjalan.')
    this.name = 'SessionChangedError'
  }
}

/** Penanda sesi yang dipakai request: id pengguna bila terautentikasi. */
export function sessionKey() {
  const { status, user } = authStore.getState()

  return status === 'authenticated' ? (user?.id ?? null) : null
}

export function assertSameSession(key: string | null) {
  if (sessionKey() !== key) throw new SessionChangedError()
}

// Hanya field kontrak yang dikirim. Server memakai `whitelistValidation`, jadi
// satu field tak dikenal membuat seluruh batch ditolak 400 dan antrean macet.
function pickInput(data: TransactionInput): TransactionInput {
  return {
    type: data.type,
    source: data.source,
    accountId: data.accountId,
    toAccountId: data.toAccountId,
    categoryId: data.categoryId,
    amount: data.amount,
    occurredOn: data.occurredOn,
    occurredAt: data.occurredAt,
    note: data.note,
  }
}

/** Operasi outbox → `SyncOperation` kontrak §3.2. */
export function toSyncOperation(operation: OutboxOperation): SyncOperation {
  const { clientId, id, baseVersion } = operation

  return operation.deleted
    ? { clientId, id, baseVersion, deleted: true }
    : { clientId, id, baseVersion, data: pickInput(operation.data) }
}

function toOutboxResult(result: SyncResultDto): OutboxResult {
  const error = result.errors?.length
    ? result.errors
        .map((item) => getErrorItemMessage(item, item.detail))
        .join(' ')
    : null

  return { clientId: result.clientId, status: result.status, error }
}

/**
 * `POST /sync/transactions` untuk satu batch (≤ 100). Baris `transaction` dari
 * setiap balasan masuk ke cermin sebelum status dikembalikan ke runner; bila
 * proses mati di antaranya, operasi dikirim ulang dan dibalas `duplicate`.
 *
 * Hanya balasan untuk `clientId` yang dikirim yang diterima, jadi balasan
 * nyasar tidak bisa mengubah operasi lain. Operasi tanpa balasan tidak
 * dikembalikan dan ditangani runner sebagai gagal.
 */
export async function pushTransactions(
  operations: OutboxOperation[],
): Promise<OutboxResult[]> {
  const session = sessionKey()
  const body: SyncPushRequest = { operations: operations.map(toSyncOperation) }
  const response = await api.post<SyncPushResponse>(SYNC_PATH, body)

  assertSameSession(session)

  const requested = new Set(operations.map((operation) => operation.clientId))
  const results = response.data.data.filter((result) =>
    requested.has(result.clientId),
  )
  const rows = results.flatMap((result) =>
    result.transaction ? [result.transaction] : [],
  )

  if (await upsertTransactions(rows)) notifyDataChanged('transactions')

  return results.map(toOutboxResult)
}

/** Satu halaman `GET /sync/transactions`. */
export async function fetchTransactionsPage(
  params: SyncPullParams,
): Promise<SyncPullResponse> {
  const response = await api.get<SyncPullResponse>(SYNC_PATH, { params })

  return response.data
}
