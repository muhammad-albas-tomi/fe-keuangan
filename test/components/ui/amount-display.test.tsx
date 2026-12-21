import { render, screen } from '@testing-library/react'

import { AmountDisplay } from '#/components/ui'

describe('AmountDisplay', () => {
  it('kosong tampil 0 redup, terisi tampil dengan titik ribuan', () => {
    const { rerender } = render(<AmountDisplay value={null} />)

    expect(screen.getByText('0')).toHaveClass('text-ink-muted')

    rerender(<AmountDisplay value={1_250_000} />)

    expect(screen.getByText('1.250.000')).toHaveClass('text-ink')
    expect(screen.getByRole('status')).toHaveTextContent(
      'Nominal: Rp 1.250.000',
    )
  })

  it('angka sangat panjang mengecil agar tidak meluber', () => {
    render(<AmountDisplay value={Number.MAX_SAFE_INTEGER} />)

    expect(screen.getByText('9.007.199.254.740.991')).toHaveClass('text-3xl')
  })

  it('error dibacakan sebagai alert', () => {
    render(<AmountDisplay error="Isi nominalnya dulu." value={null} />)

    expect(screen.getByRole('alert')).toHaveTextContent('Isi nominalnya dulu.')
  })
})
