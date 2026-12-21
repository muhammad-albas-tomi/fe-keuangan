import { useEffect, useState } from 'react'

import { useDebouncedCallback } from '#/hooks/use-debounced-callback'

import { useDataTableContext } from './context'

export interface DataTableSearchProps {
  placeholder?: string
  label?: string
  debounceMs?: number
}

export function DataTableSearch({
  placeholder = 'Cari...',
  label,
  debounceMs = 500,
}: DataTableSearchProps) {
  const { params, updateParam } = useDataTableContext()

  const currentSearch = String(params.search || '')
  const [value, setValue] = useState(currentSearch)
  const debouncedSetSearch = useDebouncedCallback(
    (search: string) => updateParam('search', search),
    debounceMs,
  )

  useEffect(() => {
    setValue(currentSearch)
  }, [currentSearch])

  return (
    <div className="w-full md:w-1/4">
      {label ? <label className="text-sm font-medium">{label}</label> : null}
      <input
        aria-label={label ?? 'Pencarian'}
        className="w-full rounded-md border px-3 py-2 text-sm"
        data-testid="datatable-search"
        placeholder={placeholder}
        type="text"
        value={value}
        onChange={(e) => {
          setValue(e.target.value)
          debouncedSetSearch(e.target.value)
        }}
      />
    </div>
  )
}
