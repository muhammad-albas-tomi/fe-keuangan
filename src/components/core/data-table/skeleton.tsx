export interface DataTableSkeletonProps {
  rows?: number
  cols: number
}

export function DataTableSkeleton({ rows = 10, cols }: DataTableSkeletonProps) {
  return Array.from({ length: rows }, (_, key) => (
    <tr data-testid="datatable-skeleton-row" key={`skeleton-${key}`}>
      {Array.from({ length: cols }, (_cell, colKey) => (
        <td className="px-4 py-3" key={`skeleton-col-${colKey}`}>
          <div className="h-5 w-full animate-pulse rounded-md bg-surface-muted" />
        </td>
      ))}
    </tr>
  ))
}
