import { createFileRoute } from '@tanstack/react-router'

import { isLocalDate } from '#/components/transactions/transaction-values'
import type { LocalDate } from '#/types/api/transaction'

import { ReportsPage } from './-components/reports-page'

type ReportsSearch = {
  /** `periodStart` periode terpilih; tanpa nilai = periode terbaru. */
  periode?: LocalDate
}

export const Route = createFileRoute('/(authenticated)/reports/')({
  validateSearch: (search: Record<string, unknown>): ReportsSearch =>
    typeof search.periode === 'string' && isLocalDate(search.periode)
      ? { periode: search.periode }
      : {},
  component: ReportsPage,
})
