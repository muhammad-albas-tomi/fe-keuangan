import type { ReactNode } from 'react'

import type { EntityType, ParamsType } from '#/types/core/entity'

import { DataTableError } from './error'
import type { DataTableLimitationProps } from './limitation'
import { DataTableLimitation } from './limitation'
import type { DataTablePaginationProps } from './pagination'
import { DataTablePagination } from './pagination'
import { DataTableProvider } from './provider'
import type { DataTableSearchProps } from './search'
import { DataTableSearch } from './search'
import { DataTableTotal } from './total'
import type { DataTableTotalProps } from './total'
import type { DataTableUIProps } from './ui'
import { DataTableUI } from './ui'

export interface DataTableProps<
  T extends EntityType,
> extends DataTableUIProps<T> {
  withPagination?: boolean
  withTotal?: boolean
  withLimitation?: boolean
  withSearch?: boolean
  showRowNumber?: boolean
  topSection?: ReactNode
  bottomSection?: ReactNode
  defaultLimit?: number
  onPageChange?: (page: number, limit: number) => void
  onSearchChange?: (search: string) => void

  context: string
  params?: Partial<ParamsType>

  limitationProps?: DataTableLimitationProps
  paginationProps?: DataTablePaginationProps
  searchProps?: DataTableSearchProps
  totalProps?: DataTableTotalProps
  topSectionProps?: React.HTMLAttributes<HTMLDivElement>
  bottomSectionProps?: React.HTMLAttributes<HTMLDivElement>
}

export function DataTable<T extends EntityType>({
  withLimitation = false,
  withPagination = false,
  withSearch = false,
  withTotal = false,
  bottomSection,
  topSection,

  bottomSectionProps,
  limitationProps,
  paginationProps,
  searchProps,
  topSectionProps,
  totalProps,

  showRowNumber,

  columns,
  messages,

  context,
  params,

  defaultLimit,
  onPageChange,
  onSearchChange,
}: DataTableProps<T>) {
  const children = (
    <div className="flex h-full w-full flex-col gap-4">
      <div
        className="flex items-center justify-between rounded-xl shrink-0"
        {...topSectionProps}
      >
        {topSection}

        {withSearch && <DataTableSearch {...searchProps} />}
      </div>
      <div className="flex flex-col rounded-[20px] bg-surface-muted gap-4 p-1">
        <div className="overflow-auto rounded-lg min-h-0">
          <div className="rounded-lg bg-surface">
            <DataTableUI
              columns={columns}
              messages={messages}
              showRowNumber={showRowNumber}
            />
          </div>
        </div>

        <div
          className="flex flex-col px-4 py-2.5 items-center justify-between gap-4 shrink-0 min-h-14 sm:flex-row"
          {...bottomSectionProps}
        >
          <div className="flex flex-wrap items-center justify-center gap-2 text-sm sm:justify-start text-ink-muted">
            {withLimitation && <DataTableLimitation {...limitationProps} />}

            {withTotal && <DataTableTotal {...totalProps} />}
          </div>

          <div className="flex items-center justify-center sm:justify-end gap-4">
            {withPagination && <DataTablePagination {...paginationProps} />}

            {bottomSection}
          </div>
        </div>
      </div>
      <DataTableError />
    </div>
  )

  return (
    <DataTableProvider<T>
      context={context}
      defaultLimit={defaultLimit}
      params={params}
      onPageChange={onPageChange}
      onSearchChange={onSearchChange}
    >
      {children}
    </DataTableProvider>
  )
}
