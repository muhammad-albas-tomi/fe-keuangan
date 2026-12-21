import type { ColumnDef } from '@tanstack/react-table'

import type { UserResponse } from '#/types/user'

export const columns: ColumnDef<UserResponse>[] = [
  {
    accessorKey: 'fullName',
    header: 'Nama Lengkap',
    cell: (info) => info.getValue() || '-',
  },
  {
    accessorKey: 'username',
    header: 'Username',
    cell: (info) => info.getValue() || '-',
  },
  {
    accessorKey: 'role',
    header: 'Role',
    cell: (info) => {
      const role = info.getValue() as string

      if (!role) return '-'

      return role.toLowerCase() === 'superadmin'
        ? 'Superadmin'
        : 'Operator Wilayah'
    },
  },

  {
    accessorKey: 'isActive',
    header: 'Status Akun',
    cell: (info) => {
      const isActive = info.getValue() as boolean | null

      return (
        <span
          className={`rounded-full px-2 py-1 text-xs font-medium ${
            isActive ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'
          }`}
        >
          {isActive ? 'Aktif' : 'Nonaktif'}
        </span>
      )
    },
  },
]
