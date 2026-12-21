import { useEffect } from 'react'

import { useDataTableContext } from './context'

export function DataTableError() {
  const { error, isError } = useDataTableContext()

  useEffect(() => {
    if (isError && error) {
      console.error('Gagal Memuat Data', error)
    }
  }, [isError, error])

  if (!isError) return null

  return (
    <div
      className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
      role="alert"
    >
      Gagal Memuat Data — Terjadi kesalahan saat memuat data. Silakan coba lagi.
    </div>
  )
}
