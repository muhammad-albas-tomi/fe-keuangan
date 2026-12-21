import { createFileRoute } from '@tanstack/react-router'

import { AccountsPage } from './-components/accounts-page'

export const Route = createFileRoute('/(authenticated)/accounts/')({
  component: AccountsPage,
})
