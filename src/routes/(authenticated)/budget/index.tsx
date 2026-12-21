import { createFileRoute } from '@tanstack/react-router'

import { BudgetPage } from './-components/budget-page'

export const Route = createFileRoute('/(authenticated)/budget/')({
  component: BudgetPage,
})
