import { createFileRoute } from '@tanstack/react-router'

import { SecurityPage } from './-components/security-page'

export const Route = createFileRoute('/(authenticated)/security/')({
  component: SecurityPage,
})
