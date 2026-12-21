import '../db/structured-clone'
import 'fake-indexeddb/auto'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import { deleteDB } from 'idb'
import type { ReactNode } from 'react'

import { notifyDataChanged } from '#/lib/db/changes'
import { closeDb } from '#/lib/db/database'
import { DB_NAME } from '#/lib/db/schema'
import { put } from '#/lib/db/stores'
import { useTransactionsView } from '#/lib/transactions/queries'
import {
  deleteTransaction,
  recordTransaction,
} from '#/lib/transactions/repository'

import { makeDraft, makeTransaction } from './fixtures'

function setup() {
  const client = new QueryClient()
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  )

  return { wrapper }
}

afterEach(async () => {
  await closeDb()
  await deleteDB(DB_NAME)
})

describe('lib/transactions/queries', () => {
  it('memuat tampilan dan menyegarkan diri setelah catat dan hapus', async () => {
    const { wrapper } = setup()
    const { result } = renderHook(() => useTransactionsView(), { wrapper })

    await waitFor(() => expect(result.current.data).toEqual([]))

    let id = ''

    await act(async () => {
      id = await recordTransaction(makeDraft({ amount: 12_000 }))
    })
    await waitFor(() =>
      expect(result.current.data).toEqual([
        expect.objectContaining({ id, amount: 12_000, syncState: 'pending' }),
      ]),
    )

    await act(async () => {
      await deleteTransaction(id)
    })
    await waitFor(() => expect(result.current.data).toEqual([]))
  })

  it('perubahan cermin (pull) memicu pembacaan ulang; store lain tidak', async () => {
    const { wrapper } = setup()
    const { result } = renderHook(
      () => useTransactionsView({ accountId: 'acc-1' }),
      { wrapper },
    )

    await waitFor(() => expect(result.current.data).toEqual([]))
    await put('transactions', makeTransaction({ id: 'tx-1' }))
    act(() => notifyDataChanged('accounts'))
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(result.current.data).toEqual([])

    act(() => notifyDataChanged('transactions'))
    await waitFor(() => expect(result.current.data).toHaveLength(1))
  })
})
