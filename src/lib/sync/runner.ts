import { notifyDataChanged } from '#/lib/db/changes'
import {
  listPending,
  markFailed,
  markResult,
  markSending,
  pruneAcknowledged,
  requeueSending,
} from '#/lib/db/outbox'
import type { OutboxResult } from '#/lib/db/outbox'
import type { OutboxOperation } from '#/lib/db/schema'

export const SYNC_LOCK_NAME = 'batas-harian:sync'

export type SyncRunnerOptions = {
  // Mengirim operasi ke server dan mengembalikan status per `clientId` (D-17).
  // Melempar bila request gagal (jaringan, 5xx): operasi dicoba lagi.
  push: (operations: OutboxOperation[]) => Promise<OutboxResult[]>
  // Menarik perubahan server. Dipanggil setelah antrean kosong di setiap
  // putaran, jadi tidak pernah mendahului push. Melempar bila gagal.
  pull?: () => Promise<void>
  isOnline: () => boolean
  // D-18: sinkron menunggu refresh sesi berhasil.
  isAuthenticated: () => boolean
  baseDelayMs?: number
  maxDelayMs?: number
  batchSize?: number
}

export type SyncRunner = {
  // Pemicu manual. Tidak pernah reject; kegagalan dijadwalkan ulang (backoff).
  run: () => Promise<void>
  // Memasang pemicu `online` dan `visibilitychange`, lalu menjalankan sekali.
  start: () => void
  stop: () => void
  // Jeda percobaan ulang yang sedang dijadwalkan, `null` bila tidak ada.
  getRetryDelay: () => number | null
}

export function createSyncRunner({
  push,
  pull,
  isOnline,
  isAuthenticated,
  baseDelayMs = 1_000,
  maxDelayMs = 5 * 60_000,
  batchSize = 50,
}: SyncRunnerOptions): SyncRunner {
  let inFlight: Promise<void> | null = null
  // Jumlah pemicu yang datang selama sinkron berjalan.
  let lateTriggers = 0
  let failures = 0
  let retryTimer: ReturnType<typeof setTimeout> | undefined
  let retryDelay: number | null = null

  const canRun = () => isAuthenticated() && isOnline()

  function clearRetry() {
    clearTimeout(retryTimer)
    retryTimer = undefined
    retryDelay = null
  }

  async function pushBatch(operations: OutboxOperation[]) {
    const clientIds = operations.map((operation) => operation.clientId)
    let results: OutboxResult[]

    try {
      results = await push(operations)
    } catch (error) {
      await markFailed(
        clientIds,
        error instanceof Error ? error.message : String(error),
      )
      throw error
    }

    await markResult(results)
    // Operasi yang sudah dikonfirmasi tidak perlu disimpan; `conflict` dan
    // `rejected` tetap sampai pengguna menutupnya.
    await pruneAcknowledged()
    notifyDataChanged('outbox')

    const answered = new Set(results.map((result) => result.clientId))
    const unanswered = clientIds.filter((clientId) => !answered.has(clientId))

    if (unanswered.length > 0) {
      const message = 'Server tidak membalas status operasi.'

      await markFailed(unanswered, message)
      throw new Error(message)
    }
  }

  async function drain() {
    await requeueSending()

    while (canRun()) {
      const pending = await listPending(batchSize)

      if (pending.length === 0) break

      const claimed = await markSending(
        pending.map((operation) => operation.clientId),
      )

      if (claimed.length > 0) await pushBatch(claimed)
    }

    if (pull && canRun()) await pull()
  }

  // Satu sinkron di seluruh tab. Tab yang tidak mendapat kunci melewatkan
  // gilirannya karena tab pemegang kunci menguras antrean bersama.
  // Mengembalikan `false` bila task tidak dijalankan karena kalah kunci.
  async function withSyncLock(task: () => Promise<void>) {
    if ('locks' in navigator) {
      return navigator.locks.request(
        SYNC_LOCK_NAME,
        { ifAvailable: true },
        async (lock) => {
          if (!lock) return false

          await task()

          return true
        },
      )
    }

    await task()

    return true
  }

  async function execute() {
    try {
      const ran = await withSyncLock(async () => {
        let handled: number

        do {
          handled = lateTriggers
          await drain()
        } while (lateTriggers !== handled && canRun())
      })

      // Kalah kunci bukan keberhasilan: hitungan backoff tetap.
      if (ran) failures = 0
    } catch {
      failures += 1
      retryDelay = Math.min(baseDelayMs * 2 ** (failures - 1), maxDelayMs)
      retryTimer = setTimeout(() => void run(), retryDelay)
    }
  }

  function run() {
    // Single-flight di tab ini: pemicu selama berjalan digabung menjadi satu
    // putaran tambahan agar operasi yang baru diantre ikut terkirim.
    if (inFlight) {
      lateTriggers += 1

      return inFlight
    }

    if (!canRun()) return Promise.resolve()

    clearRetry()
    inFlight = execute().finally(() => {
      inFlight = null
    })

    return inFlight
  }

  const onOnline = () => void run()
  const onVisibilityChange = () => {
    if (document.visibilityState === 'visible') void run()
  }

  return {
    run,
    start() {
      window.addEventListener('online', onOnline)
      document.addEventListener('visibilitychange', onVisibilityChange)
      void run()
    },
    stop() {
      window.removeEventListener('online', onOnline)
      document.removeEventListener('visibilitychange', onVisibilityChange)
      clearRetry()
    },
    getRetryDelay: () => retryDelay,
  }
}
