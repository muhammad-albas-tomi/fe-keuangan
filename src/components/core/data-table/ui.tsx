import {
  flexRender,
  getCoreRowModel,
  useReactTable,
} from '@tanstack/react-table'
import { useMemo } from 'react'
import type { ColumnDef } from '@tanstack/react-table'

import type { EntityType } from '#/types/core/entity'

import { useDataTableContext } from './context'
import { DataTableSkeleton } from './skeleton'

export interface DataTableUIProps<T extends EntityType> {
  columns: ColumnDef<T>[]
  messages?: {
    empty?: string
  }
  showRowNumber?: boolean
}

export function DataTableUI<T extends EntityType>({
  columns,
  messages,
  showRowNumber = false,
}: DataTableUIProps<T>) {
  const { data, isPending, params } = useDataTableContext<T>()

  const tableColumns = useMemo(() => {
    if (!showRowNumber) return columns

    const rowNumberColumn: ColumnDef<T> = {
      id: 'row-number',
      header: 'No',
      cell: ({ row }) =>
        (Number(params.page ?? 1) - 1) * Number(params.limit ?? 10) +
        row.index +
        1,
    }

    return [rowNumberColumn, ...columns]
  }, [columns, showRowNumber, params.page, params.limit])

  const table = useReactTable({
    data,
    columns: tableColumns,
    getCoreRowModel: getCoreRowModel(),
  })

  return (
    <table className="w-full text-left text-sm">
      <thead className="bg-gray-50">
        {table.getHeaderGroups().map((headerGroup) => (
          <tr key={headerGroup.id}>
            {headerGroup.headers.map((header) => (
              <th
                className="px-4 py-3 font-medium text-gray-600"
                key={header.id}
                scope="col"
              >
                {header.isPlaceholder
                  ? null
                  : flexRender(
                      header.column.columnDef.header,
                      header.getContext(),
                    )}
              </th>
            ))}
          </tr>
        ))}
      </thead>
      <tbody>
        {isPending ? (
          <DataTableSkeleton
            cols={tableColumns.length}
            rows={Number(params.limit ?? 10)}
          />
        ) : table.getRowModel().rows.length === 0 ? (
          <tr>
            <td
              className="px-4 py-8 text-center text-gray-500"
              colSpan={tableColumns.length}
            >
              {messages?.empty ?? 'Tidak ada data ditemukan.'}
            </td>
          </tr>
        ) : (
          table.getRowModel().rows.map((row) => (
            <tr
              className="border-t border-gray-100 hover:bg-gray-50"
              key={row.id}
            >
              {row.getVisibleCells().map((cell) => (
                <td className="px-4 py-3" key={cell.id}>
                  {flexRender(cell.column.columnDef.cell, cell.getContext())}
                </td>
              ))}
            </tr>
          ))
        )}
      </tbody>
    </table>
  )
}
