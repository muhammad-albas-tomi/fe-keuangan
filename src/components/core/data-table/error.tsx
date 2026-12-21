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
      className="rounded-md border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger"
      role="alert"
    >
      Gagal Memuat Data — Terjadi kesalahan saat memuat data. Silakan coba lagi.
    </div>
  )
}
