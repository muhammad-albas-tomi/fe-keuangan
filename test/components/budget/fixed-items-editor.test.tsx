import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'

import { FixedItemsEditor } from '#/components/budget/fixed-items-editor'
import {
  FIXED_ITEMS_MAX,
  newFixedItemDraft,
} from '#/components/budget/fixed-items'
import type {
  FixedItemDraft,
  FixedItemsErrors,
} from '#/components/budget/fixed-items'
import type { CategoryDto } from '#/types/api/category'

function category(id: string, name: string, extra: Partial<CategoryDto> = {}) {
  return {
    id,
    name,
    kind: 'fixed',
    monthlyLimit: null,
    archivedAt: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...extra,
  } satisfies CategoryDto
}

const CATEGORIES: CategoryDto[] = [
  category('c-sewa', 'Sewa'),
  category('c-listrik', 'Listrik'),
  category('c-makan', 'Makan', { kind: 'flexible' }),
  category('c-lama', 'Langganan lama', { archivedAt: '2026-01-02T00:00:00Z' }),
]

function Harness({
  initial = [],
  categories = CATEGORIES,
  categoriesFailed,
  errors,
}: {
  initial?: FixedItemDraft[]
  categories?: CategoryDto[]
  categoriesFailed?: boolean
  errors?: FixedItemsErrors
}) {
  const [items, setItems] = useState(initial)

  return (
    <FixedItemsEditor
      categories={categories}
      categoriesFailed={categoriesFailed}
      errors={errors}
      items={items}
      onChange={setItems}
    />
  )
}

describe('FixedItemsEditor', () => {
  it('menampilkan hanya kategori tetap aktif sebagai saran', () => {
    render(<Harness />)

    const group = screen.getByRole('group', { name: 'Saran tagihan' })

    expect(within(group).getByLabelText('Sewa')).toBeInTheDocument()
    expect(within(group).getByLabelText('Listrik')).toBeInTheDocument()
    expect(within(group).queryByLabelText('Makan')).not.toBeInTheDocument()
    expect(
      within(group).queryByLabelText('Langganan lama'),
    ).not.toBeInTheDocument()
    expect(screen.getByText(/belum ada tagihan/i)).toBeInTheDocument()
  })

  it('mencentang saran menambah baris bernama kategori; mencabut membuangnya', async () => {
    const user = userEvent.setup()

    render(<Harness />)

    await user.click(screen.getByLabelText('Sewa'))

    expect(screen.getByLabelText('Sewa')).toBeChecked()
    expect(screen.getByLabelText('Nama tagihan 1')).toHaveValue('Sewa')

    await user.click(screen.getByLabelText('Sewa'))

    expect(screen.queryByLabelText('Nama tagihan 1')).not.toBeInTheDocument()
  })

  it('mengisi nominal dan tanggal memperbarui total', async () => {
    const user = userEvent.setup()

    render(<Harness />)

    await user.click(screen.getByLabelText('Sewa'))
    await user.type(screen.getByLabelText('Nominal 1'), '1500000')
    await user.selectOptions(screen.getByLabelText('Jatuh tempo 1'), '5')

    expect(screen.getByLabelText('Nominal 1')).toHaveValue('1.500.000')
    expect(screen.getByLabelText('Jatuh tempo 1')).toHaveValue('5')
    expect(screen.getByLabelText('Total tagihan per bulan')).toHaveTextContent(
      /1\.500\.000/,
    )

    await user.selectOptions(screen.getByLabelText('Jatuh tempo 1'), '')

    expect(screen.getByLabelText('Jatuh tempo 1')).toHaveValue('')
  })

  it('menambah tagihan bebas, mengganti nama, dan menghapusnya', async () => {
    const user = userEvent.setup()

    render(<Harness />)

    await user.click(
      screen.getByRole('button', { name: 'Tambah tagihan lain' }),
    )
    await user.type(screen.getByLabelText('Nama tagihan 1'), 'Arisan')

    expect(screen.getByLabelText('Nama tagihan 1')).toHaveValue('Arisan')

    await user.click(
      screen.getByRole('button', { name: 'Hapus tagihan 1: Arisan' }),
    )

    expect(screen.queryByLabelText('Nama tagihan 1')).not.toBeInTheDocument()
  })

  it('menampilkan error per baris dan error umum', () => {
    const first = newFixedItemDraft({ name: '', amount: null })
    const second = newFixedItemDraft({ name: 'Net', amount: 1 })

    render(
      <Harness
        errors={{
          form: 'Maksimal 50 tagihan.',
          byKey: {
            [first.key]: { name: 'Nama wajib', amount: 'Nominal wajib' },
          },
        }}
        initial={[first, second]}
      />,
    )

    expect(screen.getByLabelText('Nama tagihan 1')).toHaveAccessibleDescription(
      'Nama wajib',
    )
    expect(screen.getByLabelText('Nominal 1')).toBeInvalid()
    expect(screen.getByLabelText('Nama tagihan 2')).toBeValid()
    expect(screen.getByText('Maksimal 50 tagihan.')).toBeInTheDocument()
  })

  it('menjelaskan ketikan nominal yang ditolak', async () => {
    const user = userEvent.setup()

    render(<Harness initial={[newFixedItemDraft({ name: 'A' })]} />)

    await user.type(screen.getByLabelText('Nominal 1'), '1,')

    expect(screen.getByRole('alert')).toHaveTextContent(/angka bulat/i)
  })

  it('menonaktifkan tambah saat mencapai batas', () => {
    const items = Array.from({ length: FIXED_ITEMS_MAX }, () =>
      newFixedItemDraft({ name: 'A', amount: 1 }),
    )

    render(<Harness initial={items} />)

    expect(
      screen.getByRole('button', { name: 'Tambah tagihan lain' }),
    ).toBeDisabled()
    expect(screen.getByText(/batas maksimal/i)).toBeInTheDocument()
  })

  it('tetap bisa dipakai saat saran gagal dimuat', () => {
    render(<Harness categoriesFailed />)

    expect(screen.getByText(/saran belum bisa dimuat/i)).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Tambah tagihan lain' }),
    ).toBeEnabled()
  })

  it('menampilkan status memuat dan daftar saran kosong', () => {
    const { rerender } = render(
      <FixedItemsEditor
        categories={undefined}
        items={[]}
        onChange={jest.fn()}
      />,
    )

    expect(screen.getByLabelText('Memuat saran tagihan')).toHaveAttribute(
      'aria-busy',
      'true',
    )

    rerender(
      <FixedItemsEditor categories={[]} items={[]} onChange={jest.fn()} />,
    )

    expect(screen.getByText(/belum ada kategori tetap/i)).toBeInTheDocument()
  })

  it('menonaktifkan semua kontrol saat disabled', () => {
    render(
      <FixedItemsEditor
        categories={CATEGORIES}
        items={[newFixedItemDraft({ name: 'A', amount: 1 })]}
        disabled
        onChange={jest.fn()}
      />,
    )

    expect(screen.getByLabelText('Sewa')).toBeDisabled()
    expect(screen.getByLabelText('Nama tagihan 1')).toBeDisabled()
    expect(screen.getByLabelText('Nominal 1')).toBeDisabled()
    expect(screen.getByLabelText('Jatuh tempo 1')).toBeDisabled()
    expect(
      screen.getByRole('button', { name: 'Tambah tagihan lain' }),
    ).toBeDisabled()
  })
})
