import { useDataTableContext } from './context'
import { defaultLimitOptions } from '#/utils/core/data-table'

export interface DataTableLimitationProps {
  customLimitOptions?: number[]
}

export function DataTableLimitation({
  customLimitOptions,
}: DataTableLimitationProps) {
  const { params, updateParam } = useDataTableContext()
  const options = customLimitOptions ?? defaultLimitOptions

  return (
    <label className="flex items-center gap-2 text-sm text-ink-muted">
      Tampilkan
      <select
        aria-label="Jumlah baris per halaman"
        className="rounded border px-2 py-1 text-sm"
        data-testid="datatable-limit"
        value={Number(params.limit)}
        onChange={(e) => updateParam('limit', Number(e.target.value))}
      >
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    </label>
  )
}
