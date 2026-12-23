import '../db/structured-clone'
import 'fake-indexeddb/auto'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import { deleteDB } from 'idb'
import type { ReactNode } from 'react'

import { notifyDataChanged } from '#/lib/db/changes'
import { closeDb } from '#/lib/db/database'
import { BUDGET_CURRENT_KEY, DB_NAME } from '#/lib/db/schema'
import { kvSet } from '#/lib/db/stores'
import { useReportPeriods } from '#/lib/reports/queries'
import { useRefetchReportsAfterSync } from '#/lib/reports/sync'
import { SYNC_LAST_SYNCED_KEY, markSynced } from '#/lib/sync/status'

import { item, makePeriod, requests, serve } from './fixtures'

function renderReports() {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: 5 * 60 * 1000 } },
  })
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  )

  return renderHook(
    () => {
      useRefetchReportsAfterSync()

      return useReportPeriods()
    },
    { wrapper },
  )
}

/** Memberi waktu bacaan IndexedDB berantai dan kueri yang (tidak) berjalan. */
async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 50))
  })
}

afterEach(async () => {
  await closeDb()
  await deleteDB(DB_NAME)
})

describe('lib/reports/sync', () => {
  it('mengambil ulang laporan setiap putaran sinkron selesai, bukan pada perubahan kv lain', async () => {
    await kvSet(SYNC_LAST_SYNCED_KEY, '2026-12-23T01:00:00.000Z')
    serve({ 'GET /reports/periods': (config) => item(config, [makePeriod()]) })

    const { result } = renderReports()

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    await settle()
    expect(requests).toHaveLength(1)

    // Cache anggaran berubah, sinkron belum selesai: tidak diambil ulang.
    await act(async () => {
      await kvSet(BUDGET_CURRENT_KEY, null)
      notifyDataChanged('kv')
    })
    await settle()
    expect(requests).toHaveLength(1)

    await act(async () => {
      await markSynced(new Date('2026-12-23T02:00:00.000Z'))
    })
    await waitFor(() => expect(requests).toHaveLength(2))

    await act(async () => {
      await markSynced(new Date('2026-12-23T03:00:00.000Z'))
    })
    await waitFor(() => expect(requests).toHaveLength(3))
  })

  it('sinkron pertama di perangkat ini juga memicu ambil ulang', async () => {
    serve({ 'GET /reports/periods': (config) => item(config, [makePeriod()]) })

    const { result } = renderReports()

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    await settle()

    await act(async () => {
      await markSynced(new Date('2026-12-23T02:00:00.000Z'))
    })
    await waitFor(() => expect(requests).toHaveLength(2))
  })
})
