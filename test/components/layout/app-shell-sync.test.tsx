import '../../lib/db/structured-clone'
import 'fake-indexeddb/auto'
import { screen } from '@testing-library/react'
import { deleteDB } from 'idb'

import { AppShell } from '#/components/layout/app-shell'
import { closeDb } from '#/lib/db/database'
import { enqueue } from '#/lib/db/outbox'
import { DB_NAME } from '#/lib/db/schema'

import { makeTransactionInput } from '../../lib/db/fixtures'
import { renderInRouter } from './router'

jest.mock('#/lib/pwa/persist-storage', () => ({
  requestPersistentStorage: jest.fn().mockResolvedValue('persisted'),
}))

afterEach(async () => {
  await closeDb()
  await deleteDB(DB_NAME)
})

describe('AppShell: penanda sinkron', () => {
  it('menampilkan jumlah belum tersinkron di atas konten', async () => {
    await enqueue({
      entity: 'transaction',
      id: 'tx-1',
      baseVersion: null,
      data: makeTransactionInput(),
    })
    await renderInRouter(AppShell)

    const indicator = await screen.findByTestId('sync-indicator')

    expect(indicator).toHaveTextContent('1 belum tersinkron')
    expect(screen.getByTestId('app-shell')).toContainElement(indicator)
  })

  it('tidak menampilkan penanda saat tidak ada yang tertunda', async () => {
    await renderInRouter(AppShell)

    expect(screen.queryByTestId('sync-indicator')).not.toBeInTheDocument()
  })
})
