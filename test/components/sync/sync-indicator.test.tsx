import '../../lib/db/structured-clone'
import 'fake-indexeddb/auto'
import { act, render, screen, waitFor } from '@testing-library/react'
import { deleteDB } from 'idb'

import { SyncIndicator } from '#/components/sync/sync-indicator'
import { notifyDataChanged } from '#/lib/db/changes'
import { closeDb, getDb } from '#/lib/db/database'
import { enqueue } from '#/lib/db/outbox'
import { DB_NAME } from '#/lib/db/schema'

import { makeTransactionInput } from '../../lib/db/fixtures'

function enqueueCreate(id: string) {
  return enqueue({
    entity: 'transaction',
    id,
    baseVersion: null,
    data: makeTransactionInput(),
  })
}

async function settle(status: 'conflict' | 'rejected', id: string) {
  const operation = await enqueueCreate(id)
  const db = await getDb()

  await db.put('outbox', { ...operation, status })
}

afterEach(async () => {
  await closeDb()
  await deleteDB(DB_NAME)
})

describe('SyncIndicator', () => {
  it('tidak menampilkan apa pun bila semuanya tersinkron', async () => {
    render(<SyncIndicator />)

    await act(async () => {
      notifyDataChanged('outbox')
    })

    expect(screen.queryByTestId('sync-indicator')).not.toBeInTheDocument()
  })

  it('menampilkan jumlah yang belum tersinkron dan ikut turun saat antrean terkirim', async () => {
    await enqueueCreate('tx-1')
    await enqueueCreate('tx-2')
    await enqueueCreate('tx-3')
    render(<SyncIndicator />)

    expect(await screen.findByRole('status')).toHaveTextContent(
      '3 belum tersinkron',
    )

    const db = await getDb()

    await act(async () => {
      await db.clear('outbox')
      notifyDataChanged('outbox')
    })
    await waitFor(() =>
      expect(screen.queryByTestId('sync-indicator')).not.toBeInTheDocument(),
    )
  })

  it('mengutamakan "Perlu tindakan" untuk konflik atau ditolak, dengan sisa antrean', async () => {
    await settle('conflict', 'tx-1')
    await settle('rejected', 'tx-2')
    await enqueueCreate('tx-3')
    render(<SyncIndicator />)

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Perlu tindakan · 1 belum tersinkron',
    )
    expect(screen.getByTestId('sync-indicator')).toHaveClass('bg-warn-soft')
  })

  it('hanya "Perlu tindakan" bila tidak ada antrean tersisa', async () => {
    await settle('rejected', 'tx-1')
    render(<SyncIndicator />)

    expect(await screen.findByRole('status')).toHaveTextContent(
      /^Perlu tindakan$/,
    )
  })

  it('tetap kosong bila penyimpanan lokal tidak bisa dibaca', async () => {
    const { indexedDB: original } = globalThis

    // @ts-expect-error simulasi peramban tanpa IndexedDB
    delete globalThis.indexedDB
    await closeDb()
    render(<SyncIndicator />)
    await act(async () => {
      notifyDataChanged('outbox')
    })
    globalThis.indexedDB = original

    expect(screen.queryByTestId('sync-indicator')).not.toBeInTheDocument()
  })
})
