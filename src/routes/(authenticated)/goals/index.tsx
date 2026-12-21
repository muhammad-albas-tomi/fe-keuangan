import { createFileRoute } from '@tanstack/react-router'

import { GoalsPage } from './-components/goals-page'

export const Route = createFileRoute('/(authenticated)/goals/')({
  component: GoalsPage,
})
