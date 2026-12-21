import { createFileRoute } from '@tanstack/react-router'

import { TransactionsPage } from './-components/transactions-page'

export const Route = createFileRoute('/(authenticated)/transactions/')({
  component: TransactionsPage,
})
