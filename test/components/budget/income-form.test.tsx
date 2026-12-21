import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'

import { IncomeForm } from '#/components/budget/income-form'

function Harness({ error }: { error?: string }) {
  const [income, setIncome] = useState<number | null>(null)

  return (
    <>
      <IncomeForm error={error} income={income} onIncomeChange={setIncome} />
      <output data-testid="value">{String(income)}</output>
    </>
  )
}

describe('IncomeForm', () => {
  it('memformat ribuan dan melaporkan integer', async () => {
    const user = userEvent.setup()

    render(<Harness />)

    await user.type(screen.getByLabelText('Pemasukan bulanan'), '5000000')

    expect(screen.getByLabelText('Pemasukan bulanan')).toHaveValue('5.000.000')
    expect(screen.getByTestId('value')).toHaveTextContent('5000000')
  })

  it('menjelaskan ketikan koma dan menghapus pesan setelah ketikan sah', async () => {
    const user = userEvent.setup()

    render(<Harness />)

    const input = screen.getByLabelText('Pemasukan bulanan')

    await user.type(input, '5,')

    expect(screen.getByRole('alert')).toHaveTextContent(/angka bulat/i)

    await user.type(input, '0')

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('menjelaskan nominal terlalu besar', async () => {
    const user = userEvent.setup()

    render(<Harness />)

    await user.type(
      screen.getByLabelText('Pemasukan bulanan'),
      '99999999999999999999',
    )

    expect(screen.getByRole('alert')).toHaveTextContent(/terlalu besar/i)
  })

  it('error server menang atas pesan tolak', () => {
    render(<Harness error="Isi pemasukan bulanan dulu." />)

    expect(screen.getByLabelText('Pemasukan bulanan')).toBeInvalid()
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Isi pemasukan bulanan dulu.',
    )
  })
})
