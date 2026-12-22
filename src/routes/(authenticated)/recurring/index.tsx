import { createFileRoute } from '@tanstack/react-router'

import { RecurringPage } from './-components/recurring-page'

export const Route = createFileRoute('/(authenticated)/recurring/')({
  component: RecurringPage,
})
