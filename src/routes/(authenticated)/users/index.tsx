import { createFileRoute } from '@tanstack/react-router'

import { UsersPage } from './-components/users-page'

export const Route = createFileRoute('/(authenticated)/users/')({
  component: UsersPage,
})
