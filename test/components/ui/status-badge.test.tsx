import { render, screen } from '@testing-library/react'

import { StatusBadge } from '#/components/ui'

describe('StatusBadge', () => {
  it('default netral, nada baik, waspada, dan buruk mengganti warna', () => {
    render(
      <>
        <StatusBadge>Diarsipkan</StatusBadge>
        <StatusBadge tone="good">Tersimpan</StatusBadge>
        <StatusBadge tone="warn">Hampir habis</StatusBadge>
        <StatusBadge tone="bad">Gagal</StatusBadge>
      </>,
    )

    expect(screen.getByText('Diarsipkan')).toHaveClass('text-ink-muted')
    expect(screen.getByText('Tersimpan')).toHaveClass('text-brand')
    expect(screen.getByText('Hampir habis')).toHaveClass(
      'bg-warn-soft',
      'text-warn-ink',
    )
    expect(screen.getByText('Gagal')).toHaveClass('text-danger')
  })

  it('meneruskan atribut span seperti role', () => {
    render(<StatusBadge role="status">Siap</StatusBadge>)

    expect(screen.getByRole('status')).toHaveTextContent('Siap')
  })
})
