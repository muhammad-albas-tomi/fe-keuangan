import '../db/structured-clone'
import 'fake-indexeddb/auto'
import { act, renderHook, waitFor } from '@testing-library/react'
import { deleteDB } from 'idb'

import { notifyDataChanged } from '#/lib/db/changes'
import { closeDb, getDb } from '#/lib/db/database'
import { enqueue, markSending } from '#/lib/db/outbox'
import { DB_NAME } from '#/lib/db/schema'
import {
  SYNC_LAST_SYNCED_KEY,
  markSynced,
  readSyncStatus,
  useSyncStatus,
} from '#/lib/sync/status'

import { makeTransactionInput } from '../db/fixtures'

function enqueueCreate(id: string) {
  return enqueue({
    entity: 'transaction',
    id,
    baseVersion: null,
    data: makeTransactionInput(),
  })
}

afterEach(async () => {
  await closeDb()
  await deleteDB(DB_NAME)
})

describe('lib/sync/status', () => {
  it('menghitung pending (pending + sending) terpisah dari yang perlu tindakan', async () => {
    const sending = await enqueueCreate('tx-1')
    const rejected = await enqueueCreate('tx-2')
    const conflict = await enqueueCreate('tx-3')
    const acknowledged = await enqueueCreate('tx-4')

    await enqueueCreate('tx-5')
    await markSending([sending.clientId])

    const db = await getDb()

    await db.put('outbox', { ...rejected, status: 'rejected' })
    await db.put('outbox', { ...conflict, status: 'conflict' })
    await db.put('outbox', { ...acknowledged, status: 'created' })

    expect(await readSyncStatus()).toEqual({
      pending: 2,
      needsAttention: 2,
      lastSyncedAt: null,
    })
  })

  it('markSynced menyimpan waktu dan memberi tahu pendengar', async () => {
    await markSynced(new Date('2026-12-21T03:00:00.000Z'))

    expect(await readSyncStatus()).toMatchObject({
      lastSyncedAt: '2026-12-21T03:00:00.000Z',
    })
    expect(SYNC_LAST_SYNCED_KEY).toBe('sync.transactions.lastSyncedAt')
  })

  it('hook mengikuti perubahan outbox dan kv, dan berhenti setelah unmount', async () => {
    const { result, unmount } = renderHook(() => useSyncStatus())

    expect(result.current).toEqual({
      pending: 0,
      needsAttention: 0,
      lastSyncedAt: null,
    })

    await act(async () => {
      await enqueueCreate('tx-1')
      notifyDataChanged('outbox')
    })
    await waitFor(() => expect(result.current.pending).toBe(1))

    await act(async () => {
      await markSynced(new Date('2026-12-21T03:00:00.000Z'))
    })
    await waitFor(() =>
      expect(result.current.lastSyncedAt).toBe('2026-12-21T03:00:00.000Z'),
    )

    unmount()
    await enqueueCreate('tx-2')
    notifyDataChanged('outbox')

    expect(result.current.pending).toBe(1)
  })

  it('perubahan store lain tidak memicu pembacaan ulang', async () => {
    const { result } = renderHook(() => useSyncStatus())

    await act(async () => {
      await enqueueCreate('tx-1')
      notifyDataChanged('transactions')
    })

    expect(result.current.pending).toBe(0)
  })

  it('bacaan lama yang selesai belakangan tidak menimpa yang lebih baru', async () => {
    const { result } = renderHook(() => useSyncStatus())

    await act(async () => {
      await enqueueCreate('tx-1')
      notifyDataChanged('outbox')
      await enqueueCreate('tx-2')
      notifyDataChanged('outbox')
    })
    await waitFor(() => expect(result.current.pending).toBe(2))
  })
})
