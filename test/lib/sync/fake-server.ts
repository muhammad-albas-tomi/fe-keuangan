import type { AxiosResponse, InternalAxiosRequestConfig } from 'axios'

import type {
  SyncError,
  SyncOperation,
  SyncPushRequest,
  SyncResultDto,
  SyncStatus,
} from '#/types/api/sync'
import type { TransactionDto, TransactionInput } from '#/types/api/transaction'

import { httpError, networkError, ok } from '../auth/fixtures'

type Receipt = { status: SyncStatus; errors: SyncError[] | null }

/**
 * Server sinkron tiruan yang mengikuti sprint2-breakdown §3.3 #21–#22 dan
 * §3.4: operasi diproses berurutan, `sync_receipts` per `clientId`, hapus
 * menang, server menang, `syncSeq` sebagai kursor. Dipasang sebagai adapter
 * axios, sehingga lapisan sinkron dan interceptor `api` yang asli ikut diuji.
 */
export class FakeSyncServer {
  rows = new Map<string, TransactionDto>()
  /** Batch yang diterima, dalam urutan tiba. */
  batches: SyncOperation[][] = []
  /** Tiap `GET` yang diterima. */
  pulls: Array<{ cursor: string | undefined; limit: number | undefined }> = []
  /** Token akses yang saat ini sah; selain itu → 401 `tokenInvalid`. */
  validToken = 'access'
  /** Jumlah respons push berikutnya yang hilang di jaringan setelah diproses. */
  loseResponses = 0
  /** Respons push berikutnya hanya memuat sebanyak ini hasil pertama. */
  truncateTo: number | null = null
  /** Jumlah request (push atau pull) berikutnya yang gagal 503 tanpa diproses. */
  failNext = 0
  /** Kursor yang dianggap rusak oleh server. */
  invalidCursors = new Set<string>()
  private receipts = new Map<string, Receipt>()
  private seqOf = new Map<string, number>()
  private seq = 0
  private tick = 0

  install(client: { defaults: { adapter?: unknown } }) {
    client.defaults.adapter = async (config: InternalAxiosRequestConfig) =>
      this.handle(config)
  }

  /** Penulisan oleh perangkat lain: baris baru atau versi berikutnya. */
  writeExternal(id: string, changes: Partial<TransactionDto> = {}) {
    const existing = this.rows.get(id)
    const row: TransactionDto = {
      ...(existing ?? {
        id,
        clientId: `external-${id}`,
        version: 0,
        createdAt: this.timestamp(),
        updatedAt: this.timestamp(),
        deletedAt: null,
        type: 'expense',
        source: 'manual',
        accountId: 'acc-1',
        toAccountId: null,
        categoryId: 'cat-1',
        amount: 1_000,
        occurredOn: '2026-12-21',
        occurredAt: '2026-12-21T10:00:00+07:00',
        note: null,
      }),
      ...changes,
      version: (existing?.version ?? 0) + 1,
      updatedAt: this.timestamp(),
    }

    this.rows.set(id, row)
    this.seqOf.set(id, ++this.seq)

    return row
  }

  /** Semua `clientId` yang pernah diproses. */
  get processedClientIds() {
    return [...this.receipts.keys()]
  }

  private timestamp() {
    return new Date(Date.UTC(2026, 11, 21, 3, 0, this.tick++)).toISOString()
  }

  private handle(config: InternalAxiosRequestConfig): AxiosResponse {
    if (config.headers.Authorization !== `Bearer ${this.validToken}`) {
      throw httpError(config, 401, ['tokenInvalid'])
    }

    if (this.failNext > 0) {
      this.failNext -= 1
      throw httpError(config, 503)
    }

    if (config.method === 'post') return this.push(config)

    return this.pull(config)
  }

  private push(config: InternalAxiosRequestConfig): AxiosResponse {
    const { operations } = JSON.parse(String(config.data)) as SyncPushRequest

    this.batches.push(operations)

    let results = operations.map((operation) => this.process(operation))

    if (this.loseResponses > 0) {
      this.loseResponses -= 1

      throw networkError(config)
    }

    if (this.truncateTo !== null) {
      results = results.slice(0, this.truncateTo)
      this.truncateTo = null
    }

    return ok(config, { data: results })
  }

  private pull(config: InternalAxiosRequestConfig): AxiosResponse {
    const params = (config.params ?? {}) as {
      cursor?: string
      limit?: number
    }
    const { cursor } = params
    const limit = params.limit ?? 200

    this.pulls.push({ cursor, limit: params.limit })

    if (cursor !== undefined && this.invalidCursors.has(cursor)) {
      throw httpError(config, 400, ['cursorInvalid'])
    }

    const after = cursor === undefined ? 0 : Number(cursor)
    const page = [...this.rows.values()]
      .filter((row) => (this.seqOf.get(row.id) ?? 0) > after)
      .sort((a, b) => (this.seqOf.get(a.id) ?? 0) - (this.seqOf.get(b.id) ?? 0))
      .slice(0, limit)
    const last = page.at(-1)

    return ok(config, {
      data: page,
      meta: {
        nextCursor: last ? String(this.seqOf.get(last.id)) : String(after),
        hasMore: page.length === limit,
      },
    })
  }

  private reply(
    operation: SyncOperation,
    status: SyncStatus,
    errors: SyncError[] | null = null,
  ): SyncResultDto {
    return {
      clientId: operation.clientId,
      id: operation.id,
      status,
      transaction: this.rows.get(operation.id) ?? null,
      errors,
    }
  }

  private process(operation: SyncOperation): SyncResultDto {
    const receipt = this.receipts.get(operation.clientId)

    if (receipt) {
      const repeated =
        receipt.status === 'conflict' || receipt.status === 'rejected'

      return this.reply(
        operation,
        repeated ? receipt.status : 'duplicate',
        receipt.errors,
      )
    }

    const result = this.apply(operation)

    this.receipts.set(operation.clientId, {
      status: result.status,
      errors: result.errors,
    })

    return result
  }

  private apply(operation: SyncOperation): SyncResultDto {
    const existing = this.rows.get(operation.id)
    const reject = (code: string) =>
      this.reply(operation, 'rejected', [{ code, detail: code, attr: null }])

    if ('deleted' in operation) {
      if (!existing) return reject('notFound')

      if (!existing.deletedAt) {
        this.save(operation, existing, { deletedAt: this.timestamp() })
      }

      return this.reply(operation, 'deleted')
    }

    if (operation.data.amount < 1) return reject('min')

    if (operation.baseVersion === null) {
      if (existing) return this.reply(operation, 'conflict')

      this.save(operation, undefined, operation.data)

      return this.reply(operation, 'created')
    }

    if (!existing) return reject('notFound')

    if (existing.deletedAt || existing.version !== operation.baseVersion) {
      return this.reply(operation, 'conflict')
    }

    this.save(operation, existing, operation.data)

    return this.reply(operation, 'updated')
  }

  private save(
    operation: SyncOperation,
    existing: TransactionDto | undefined,
    changes: Partial<TransactionDto>,
  ) {
    const now = this.timestamp()
    const base: TransactionDto = existing ?? {
      ...(changes as TransactionInput),
      id: operation.id,
      clientId: operation.clientId,
      version: 0,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    }

    this.rows.set(operation.id, {
      ...base,
      ...changes,
      version: base.version + 1,
      updatedAt: now,
    })
    this.seqOf.set(operation.id, ++this.seq)
  }
}
