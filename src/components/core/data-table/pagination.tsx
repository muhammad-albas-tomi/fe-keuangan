import { useDataTableContext } from './context'

export interface DataTablePaginationProps {
  total?: number
  page?: number
}

export function DataTablePagination({ total, page }: DataTablePaginationProps) {
  const { params, updateParam, meta, isPending } = useDataTableContext()

  const currentPage = page ?? Number(params.page)
  const totalPages = total ?? meta?.totalPage ?? 1
  const setPage = (p: number) => updateParam('page', p)

  const getPageNumbers = () => {
    const pages: (number | 'ellipsis')[] = []

    pages.push(1)

    if (currentPage > 3) {
      pages.push('ellipsis')
    }

    const start = Math.max(2, currentPage - 1)
    const end = Math.min(totalPages - 1, currentPage + 1)

    for (let i = start; i <= end; i++) {
      pages.push(i)
    }

    if (currentPage < totalPages - 2) {
      pages.push('ellipsis')
    }

    if (totalPages > 1) {
      pages.push(totalPages)
    }

    return pages
  }

  return (
    <div className="flex flex-col items-center gap-2">
      <nav aria-label="Navigasi halaman" className="flex items-center gap-1">
        <button
          aria-label="Halaman sebelumnya"
          className="rounded border px-3 py-1 text-sm disabled:opacity-50"
          data-testid="datatable-prev"
          disabled={currentPage === 1 || isPending}
          type="button"
          onClick={() => setPage(Math.max(1, currentPage - 1))}
        >
          Sebelumnya
        </button>

        {getPageNumbers().map((p, i) =>
          p === 'ellipsis' ? (
            <span
              aria-label="Ellipsis"
              className="pointer-events-none px-2 text-sm"
              key={`ellipsis-${i}`}
            >
              ...
            </span>
          ) : (
            <button
              aria-current={p === currentPage ? 'page' : undefined}
              aria-label={`Halaman ${p}`}
              className="rounded border px-3 py-1 text-sm disabled:opacity-50"
              data-testid={`datatable-page-${p}`}
              disabled={isPending}
              key={p}
              style={
                p === currentPage
                  ? { backgroundColor: '#0f172a', color: '#ffffff' }
                  : undefined
              }
              type="button"
              onClick={() => setPage(p)}
            >
              {p}
            </button>
          ),
        )}

        <button
          aria-label="Halaman berikutnya"
          className="rounded border px-3 py-1 text-sm disabled:opacity-50"
          data-testid="datatable-next"
          disabled={currentPage === totalPages || isPending}
          type="button"
          onClick={() => setPage(Math.min(totalPages, currentPage + 1))}
        >
          Berikutnya
        </button>
      </nav>
      <span className="text-xs text-gray-500">
        Menampilkan Halaman {currentPage} dari {totalPages} halaman
      </span>
    </div>
  )
}
