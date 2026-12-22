import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { CategoryChips } from '#/components/transactions/category-chips'

import { makeCategory } from '../../lib/categories/fixtures'

const CATEGORIES = [
  makeCategory({ id: 'makan', name: 'Makan' }),
  makeCategory({ id: 'bensin', name: 'Bensin' }),
  makeCategory({ id: 'sewa', name: 'Sewa', kind: 'fixed' }),
  makeCategory({
    id: 'lama',
    name: 'Lama',
    archivedAt: '2026-01-01T00:00:00.000Z',
  }),
]

const names = () =>
  screen
    .getAllByRole('radio')
    .map((radio) => (radio as HTMLInputElement).labels?.[0]?.textContent)

describe('CategoryChips', () => {
  it('urutan: terakhir dipakai, fleksibel, lalu tagihan tetap; arsip disembunyikan', () => {
    render(
      <CategoryChips
        categories={CATEGORIES}
        lastUsedId="makan"
        value={null}
        onChange={jest.fn()}
      />,
    )

    expect(names()).toEqual(['Makan', 'Bensin', 'Sewa'])
    expect(screen.getByText('Tagihan tetap')).toBeInTheDocument()
  })

  it('kategori terakhir dipakai tidak dipilih otomatis', () => {
    render(
      <CategoryChips
        categories={CATEGORIES}
        lastUsedId="makan"
        value={null}
        onChange={jest.fn()}
      />,
    )

    for (const radio of screen.getAllByRole('radio')) {
      expect(radio).not.toBeChecked()
    }
  })

  it('satu ketukan memilih kategori', async () => {
    const user = userEvent.setup()
    const onChange = jest.fn()

    render(
      <CategoryChips
        categories={CATEGORIES}
        value={null}
        onChange={onChange}
      />,
    )
    await user.click(screen.getByRole('radio', { name: 'Bensin' }))

    expect(onChange).toHaveBeenCalledWith('bensin')
  })

  it('tanpa kategori tetap fleksibel: label "Tagihan tetap" tidak muncul', () => {
    render(
      <CategoryChips
        categories={[CATEGORIES[0]]}
        value="makan"
        onChange={jest.fn()}
      />,
    )

    expect(screen.queryByText('Tagihan tetap')).not.toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Makan' })).toBeChecked()
  })

  it('kategori terpilih yang sudah diarsipkan tetap tampil', () => {
    render(
      <CategoryChips
        categories={CATEGORIES}
        value="lama"
        onChange={jest.fn()}
      />,
    )

    expect(screen.getByRole('radio', { name: 'Lama' })).toBeChecked()
  })

  it('kosong: pemberitahuan alih-alih grup kosong', () => {
    render(
      <CategoryChips
        categories={[CATEGORIES[3]]}
        value={null}
        onChange={jest.fn()}
      />,
    )

    expect(screen.getByRole('status')).toHaveTextContent('Belum ada kategori')
    expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument()
  })

  it('jatah habis: chip diberi penanda teks dan tetap bisa dipilih', async () => {
    const user = userEvent.setup()
    const onChange = jest.fn()

    render(
      <CategoryChips
        categories={CATEGORIES}
        exhaustedCategoryIds={new Set(['makan'])}
        value={null}
        onChange={onChange}
      />,
    )

    const makan = screen.getByRole('radio', { name: 'Makan Jatah habis' })

    expect(makan).toBeEnabled()
    expect(screen.getByRole('radio', { name: 'Bensin' })).toBeInTheDocument()
    expect(screen.getAllByText('Jatah habis')).toHaveLength(1)

    await user.click(makan)

    expect(onChange).toHaveBeenCalledWith('makan')
  })

  it('tanpa daftar jatah habis: tidak ada penanda', () => {
    render(
      <CategoryChips
        categories={CATEGORIES}
        value={null}
        onChange={jest.fn()}
      />,
    )

    expect(screen.queryByText('Jatah habis')).not.toBeInTheDocument()
  })

  it('error ditampilkan pada grup', () => {
    render(
      <CategoryChips
        categories={CATEGORIES}
        error="Pilih kategorinya."
        value={null}
        onChange={jest.fn()}
      />,
    )

    expect(screen.getByRole('radiogroup', { name: 'Kategori' })).toBeInvalid()
  })
})
