import { DataTable } from '#/components/core/data-table'
import type { UserResponse } from '#/types/user'

import { columns } from './columns'

export function UsersPage() {
  return (
    <div className="flex flex-col gap-6 p-4 sm:p-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Manajemen Users</h1>
      </div>

      <DataTable<UserResponse>
        columns={columns}
        context="users"
        messages={{
          empty: 'No users found.',
        }}
        showRowNumber
        withLimitation
        withPagination
        withSearch
        withTotal
      />
    </div>
  )
}
