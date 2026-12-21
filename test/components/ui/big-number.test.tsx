import { render, screen } from '@testing-library/react'

import { BigNumber } from '#/components/ui'

describe('BigNumber', () => {
  it('menampilkan label, angka, satuan, dan keterangan', () => {
    render(
      <BigNumber
        caption="3 akun aktif"
        label="Total saldo"
        unit="kcal"
        value="1.500"
      />,
    )

    expect(screen.getByText('Total saldo')).toBeInTheDocument()
    expect(screen.getByText('1.500')).toBeInTheDocument()
    expect(screen.getByText('kcal')).toBeInTheDocument()
    expect(screen.getByText('3 akun aktif')).toBeInTheDocument()
  })

  it('tanpa label, satuan, dan keterangan hanya merender angka', () => {
    const { container } = render(<BigNumber value="42" />)

    expect(container.querySelectorAll('p')).toHaveLength(1)
    expect(screen.getByText('42')).toBeInTheDocument()
  })
})
