import { QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'

import { DataTable } from '#/components/core/data-table'
import type { EntityType } from '#/types/core/entity'
import { getQueryClient } from '#/lib/query'
import type { ColumnDef } from '@tanstack/react-table'

const mockGet = jest.fn()

jest.mock('#/lib/axios', () => ({
  api: { get: (...args: unknown[]) => mockGet(...args) },
}))

type Row = EntityType & { title: string | null; isActive: boolean | null }

const columns: ColumnDef<Row>[] = [
  {
    accessorKey: 'title',
    header: 'Judul',
    cell: (info) => info.getValue() || '-',
  },
  {
    accessorKey: 'isActive',
    header: 'Status',
    cell: (info) => (info.getValue() ? 'Aktif' : 'Nonaktif'),
  },
]

function makeRows(from: number, to: number): Row[] {
  return Array.from({ length: to - from + 1 }, (_, i) => ({
    id: from + i,
    title: `Item ${from + i}`,
    isActive: (from + i) % 2 === 0,
  }))
}

function makePage(from: number, to: number, totalData = 25) {
  return {
    data: makeRows(from, to),
    meta: { page: 1, totalPage: 3, totalData },
  }
}

function renderTable(
  overrides: Partial<Parameters<typeof DataTable<Row>>[0]> = {},
) {
  return render(
    <QueryClientProvider client={getQueryClient()}>
      <DataTable<Row>
        columns={columns}
        context="items"
        searchProps={{ debounceMs: 10 }}
        showRowNumber
        withLimitation
        withPagination
        withSearch
        withTotal
        {...overrides}
      />
    </QueryClientProvider>,
  )
}

describe('components/core/data-table', () => {
  beforeEach(() => {
    mockGet.mockReset()
    getQueryClient().clear()
  })

  it('merender header, baris, dan nomor baris dari data API', async () => {
    mockGet.mockResolvedValueOnce({ data: makePage(1, 10) })

    renderTable()

    expect(mockGet).toHaveBeenCalledWith(
      'items?page=1&limit=10&orderBy=id%3ADESC&search=',
      { signal: expect.anything() },
    )

    expect(await screen.findByText('Item 1')).toBeInTheDocument()
    expect(screen.getByText('Item 10')).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'No' })).toBeInTheDocument()
    expect(
      screen.getByRole('columnheader', { name: 'Judul' }),
    ).toBeInTheDocument()
    const rows = screen.getAllByRole('row')

    expect(rows).toHaveLength(11)
    expect(rows[1]?.textContent).toContain('Item 1')
    expect(rows[10]?.textContent).toContain('10')
    expect(screen.getByText('dari 25 hasil')).toBeInTheDocument()
  })

  it('menampilkan skeleton saat pending dan pesan kosong saat data kosong', async () => {
    mockGet.mockReturnValueOnce(new Promise(() => undefined))

    renderTable({ messages: { empty: 'Tidak ada item.' } })

    // jumlah baris skeleton mengikuti limit (default 10)
    expect(screen.getAllByTestId('datatable-skeleton-row')).toHaveLength(10)
  })

  it('jumlah baris skeleton mengikuti limit yang aktif', async () => {
    mockGet.mockReturnValue(new Promise(() => undefined))

    renderTable({ defaultLimit: 5 })

    expect(screen.getAllByTestId('datatable-skeleton-row')).toHaveLength(5)
  })

  it('menampilkan pesan kosong saat data kosong', async () => {
    mockGet.mockResolvedValueOnce({
      data: { data: [], meta: { page: 1, totalPage: 0, totalData: 0 } },
    })

    renderTable({ messages: { empty: 'Tidak ada item.' } })

    expect(await screen.findByText('Tidak ada item.')).toBeInTheDocument()
  })

  it('tanpa flag opsional hanya merender tabel dengan pesan kosong bawaan', async () => {
    mockGet.mockResolvedValueOnce({
      data: { data: [], meta: { page: 1, totalPage: 0, totalData: 0 } },
    })

    render(
      <QueryClientProvider client={getQueryClient()}>
        <DataTable<Row> columns={columns} context="items" />
      </QueryClientProvider>,
    )

    expect(
      await screen.findByText('Tidak ada data ditemukan.'),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('columnheader', { name: 'No' }),
    ).not.toBeInTheDocument()
    expect(screen.queryByTestId('datatable-search')).not.toBeInTheDocument()
    expect(
      screen.queryByRole('navigation', { name: 'Navigasi halaman' }),
    ).not.toBeInTheDocument()
    expect(screen.queryByText(/hasil/)).not.toBeInTheDocument()
  })

  it('label search menjadi nama aksesibel input dan placeholder bawaan dipakai', async () => {
    mockGet.mockResolvedValueOnce({ data: makePage(1, 10) })

    renderTable({ searchProps: { label: 'Cari item' } })

    const input = screen.getByRole('textbox', { name: 'Cari item' })

    expect(input).toHaveAttribute('placeholder', 'Cari...')
    expect(screen.getByText('Cari item')).toBeInTheDocument()
    expect(await screen.findByText('Item 1')).toBeInTheDocument()
  })

  it('search mengubah params.search dan memicu fetch ulang', async () => {
    mockGet.mockResolvedValue({ data: makePage(1, 10) })

    renderTable()

    await screen.findByText('Item 1')

    fireEvent.change(screen.getByTestId('datatable-search'), {
      target: { value: 'budi' },
    })

    await waitFor(() => {
      expect(mockGet).toHaveBeenLastCalledWith(
        'items?page=1&limit=10&orderBy=id%3ADESC&search=budi',
        expect.anything(),
      )
    })
  })

  it('search di-debounce: ketikan beruntun hanya memicu fetch dengan nilai akhir', async () => {
    mockGet.mockResolvedValue({ data: makePage(1, 10) })

    renderTable({ searchProps: { debounceMs: 50 } })

    await screen.findByText('Item 1')

    const input = screen.getByTestId('datatable-search')

    fireEvent.change(input, { target: { value: 'b' } })
    fireEvent.change(input, { target: { value: 'bu' } })
    fireEvent.change(input, { target: { value: 'bud' } })
    fireEvent.change(input, { target: { value: 'budi' } })

    // Input mengikuti ketikan secara instan sebelum fetch terjadi.
    expect(input).toHaveValue('budi')
    expect(mockGet).not.toHaveBeenLastCalledWith(
      expect.stringContaining('search=budi'),
      expect.anything(),
    )

    await waitFor(() => {
      expect(mockGet).toHaveBeenLastCalledWith(
        'items?page=1&limit=10&orderBy=id%3ADESC&search=budi',
        expect.anything(),
      )
    })

    const urls = mockGet.mock.calls.map(([url]) => String(url))

    expect(urls.filter((url) => /search=b(&|$)/.test(url))).toHaveLength(0)
    expect(urls.filter((url) => /search=bu(&|$)/.test(url))).toHaveLength(0)
    expect(urls.filter((url) => /search=bud(&|$)/.test(url))).toHaveLength(0)
    expect(urls.filter((url) => /search=budi(&|$)/.test(url))).toHaveLength(1)
  })

  it('perubahan search mengembalikan page ke 1', async () => {
    mockGet.mockResolvedValue({ data: makePage(1, 10) })

    renderTable()

    await screen.findByText('Item 1')

    fireEvent.click(screen.getByTestId('datatable-next'))

    await waitFor(() => {
      expect(mockGet).toHaveBeenLastCalledWith(
        expect.stringContaining('page=2'),
        expect.anything(),
      )
    })

    fireEvent.change(screen.getByTestId('datatable-search'), {
      target: { value: 'budi' },
    })

    await waitFor(() => {
      expect(mockGet).toHaveBeenLastCalledWith(
        'items?page=1&limit=10&orderBy=id%3ADESC&search=budi',
        expect.anything(),
      )
    })
  })

  it('perubahan limit mengembalikan page ke 1', async () => {
    mockGet.mockResolvedValue({ data: makePage(1, 10) })

    renderTable()

    await screen.findByText('Item 1')

    fireEvent.click(screen.getByTestId('datatable-next'))

    await waitFor(() => {
      expect(mockGet).toHaveBeenLastCalledWith(
        expect.stringContaining('page=2'),
        expect.anything(),
      )
    })

    fireEvent.change(screen.getByTestId('datatable-limit'), {
      target: { value: '20' },
    })

    await waitFor(() => {
      expect(mockGet).toHaveBeenLastCalledWith(
        'items?page=1&limit=20&orderBy=id%3ADESC&search=',
        expect.anything(),
      )
    })
  })

  it('pagination next mengubah halaman', async () => {
    mockGet.mockResolvedValue({ data: makePage(1, 10) })

    renderTable()

    await screen.findByText('Item 1')

    fireEvent.click(screen.getByTestId('datatable-next'))

    await waitFor(() => {
      expect(mockGet).toHaveBeenLastCalledWith(
        'items?page=2&limit=10&orderBy=id%3ADESC&search=',
        expect.anything(),
      )
    })

    expect(await screen.findByTestId('datatable-page-2')).toHaveAttribute(
      'aria-current',
      'page',
    )
  })

  it('limitation mengubah jumlah baris per halaman', async () => {
    mockGet.mockResolvedValue({ data: makePage(1, 10) })

    renderTable()

    await screen.findByText('Item 1')

    fireEvent.change(screen.getByTestId('datatable-limit'), {
      target: { value: '20' },
    })

    await waitFor(() => {
      expect(mockGet).toHaveBeenLastCalledWith(
        'items?page=1&limit=20&orderBy=id%3ADESC&search=',
        expect.anything(),
      )
    })
  })

  it('error fetch menampilkan banner error', async () => {
    mockGet.mockRejectedValueOnce(new Error('boom'))

    renderTable()

    expect(await screen.findByRole('alert')).toBeInTheDocument()
  })

  it('useDataTableContext di luar provider melempar error', () => {
    const { useDataTableContext } = jest.requireActual(
      '#/components/core/data-table/context',
    )

    function Broken() {
      useDataTableContext()

      return null
    }

    const consoleError = jest
      .spyOn(console, 'error')
      .mockImplementation(() => undefined)

    expect(() => render(<Broken />)).toThrow(
      'useDataTableContext must be used within a DataTableProvider',
    )

    consoleError.mockRestore()
  })
})
