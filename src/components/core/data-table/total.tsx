import { useDataTableContext } from './context'

export interface DataTableTotalProps {
  label?: string
  total?: number
  className?: string
}

export function DataTableTotal({
  label = 'dari',
  total,
  className,
}: DataTableTotalProps) {
  const { meta } = useDataTableContext()
  const totalData = total ?? meta?.totalData ?? 0

  return (
    <span
      className={`text-sm font-medium whitespace-nowrap text-gray-700 ${className ?? ''}`}
    >
      {label} {totalData} hasil
    </span>
  )
}
