import { render, screen } from '@testing-library/react'

import { Button, EmptyState } from '#/components/ui'

describe('EmptyState', () => {
  it('region berlabel judul dengan deskripsi, ikon dekoratif, dan aksi', () => {
    render(
      <EmptyState
        action={<Button>Tambah akun</Button>}
        description="Tambahkan dompet atau rekening pertamamu."
        icon={<span data-testid="icon">👛</span>}
        title="Belum ada akun"
      />,
    )

    expect(
      screen.getByRole('region', { name: 'Belum ada akun' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { level: 2, name: 'Belum ada akun' }),
    ).toBeInTheDocument()
    expect(
      screen.getByText('Tambahkan dompet atau rekening pertamamu.'),
    ).toBeInTheDocument()
    expect(screen.getByTestId('icon').parentElement).toHaveAttribute(
      'aria-hidden',
      'true',
    )
    expect(
      screen.getByRole('button', { name: 'Tambah akun' }),
    ).toBeInTheDocument()
  })

  it('mendukung heading level 3 dan tampilan minimal', () => {
    render(<EmptyState headingLevel={3} title="Kosong" />)

    expect(
      screen.getByRole('heading', { level: 3, name: 'Kosong' }),
    ).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })
})
