import { authStore } from '#/lib/auth/store'
import { notifyDataChanged } from '#/lib/db/changes'
import { SYNC_CURSOR_KEY, SYNC_INITIAL_PULLED_KEY } from '#/lib/db/schema'
import { kvDelete, kvGet, kvSet } from '#/lib/db/stores'
import { ApiError } from '#/lib/errors/api-error'
import type { SyncPullResponse } from '#/types/api/sync'

import { upsertTransactions } from './mirror'
import { createSyncRunner } from './runner'
import type { SyncRunner } from './runner'
import { markSynced } from './status'
import {
  assertSameSession,
  fetchTransactionsPage,
  pushTransactions,
  sessionKey,
} from './transactions-api'

/**
 * Menarik semua perubahan transaksi sejak kursor tersimpan, halaman demi
 * halaman sampai `hasMore: false`. Urutan per halaman: tulis baris ke cermin,
 * baru simpan kursor. Proses yang mati di antaranya hanya mengulang halaman
 * itu (upsert idempoten), tidak pernah melewatkan baris.
 *
 * Kursor yang ditolak server (`cursorInvalid`) dibuang dan tarikan diulang
 * dari awal satu kali, supaya sinkron tidak macet selamanya pada kursor rusak.
 */
export async function pullTransactions(): Promise<void> {
  const session = sessionKey()
  let cursor = (await kvGet<string>(SYNC_CURSOR_KEY)) || undefined
  let restarted = false

  for (;;) {
    let page: SyncPullResponse

    try {
      page = await fetchTransactionsPage({ cursor })
    } catch (error) {
      if (
        !restarted &&
        cursor !== undefined &&
        error instanceof ApiError &&
        error.hasErrorCode('cursorInvalid')
      ) {
        restarted = true
        cursor = undefined
        await kvDelete(SYNC_CURSOR_KEY)
        await kvDelete(SYNC_INITIAL_PULLED_KEY)

        continue
      }

      throw error
    }

    assertSameSession(session)

    if (await upsertTransactions(page.data)) notifyDataChanged('transactions')

    await kvSet(SYNC_CURSOR_KEY, page.meta.nextCursor)

    // Halaman kosong berarti kursor tidak maju; berhenti agar tidak berputar.
    if (!page.meta.hasMore || page.data.length === 0) break

    cursor = page.meta.nextCursor || undefined
  }

  if (!(await kvGet(SYNC_INITIAL_PULLED_KEY))) {
    await kvSet(SYNC_INITIAL_PULLED_KEY, true)
    notifyDataChanged('kv')
  }
}

/** Runner sinkron transaksi: push outbox lalu pull, memakai sesi `authStore`. */
export function createTransactionSyncRunner(): SyncRunner {
  return createSyncRunner({
    push: pushTransactions,
    pull: async () => {
      await pullTransactions()
      await markSynced()
    },
    isOnline: () => navigator.onLine,
    isAuthenticated: () => authStore.getState().status === 'authenticated',
  })
}
