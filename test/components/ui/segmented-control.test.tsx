import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'

import { SegmentedControl } from '#/components/ui'

type Kind = 'expense' | 'income'

const OPTIONS = [
  { value: 'expense', label: 'Pengeluaran' },
  { value: 'income', label: 'Pemasukan' },
] as const

function Harness({ onChange }: { onChange?: (value: Kind) => void }) {
  const [kind, setKind] = useState<Kind>('expense')

  return (
    <SegmentedControl<Kind>
      label="Jenis kategori"
      options={OPTIONS}
      value={kind}
      onChange={(value) => {
        onChange?.(value)
        setKind(value)
      }}
    />
  )
}

describe('SegmentedControl', () => {
  it('radiogroup berlabel dengan opsi terpilih', () => {
    render(<Harness />)

    expect(
      screen.getByRole('radiogroup', { name: 'Jenis kategori' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Pengeluaran' })).toBeChecked()
    expect(screen.getByLabelText('Pemasukan')).not.toBeChecked()
  })

  it('Tab fokus ke opsi terpilih, panah memindah pilihan', async () => {
    const user = userEvent.setup()
    const onChange = jest.fn()

    render(<Harness onChange={onChange} />)

    await user.tab()
    expect(screen.getByRole('radio', { name: 'Pengeluaran' })).toHaveFocus()

    await user.keyboard('{ArrowRight}')

    const income = screen.getByRole('radio', { name: 'Pemasukan' })

    expect(income).toHaveFocus()
    expect(income).toBeChecked()
    expect(onChange).toHaveBeenLastCalledWith('income')
  })

  it('klik label memilih opsi', async () => {
    const user = userEvent.setup()

    render(<Harness />)

    await user.click(screen.getByText('Pemasukan'))

    expect(screen.getByRole('radio', { name: 'Pemasukan' })).toBeChecked()
  })

  it('hideLabel tetap memberi nama aksesibel; disabled mengunci opsi', () => {
    render(
      <SegmentedControl
        disabled
        hideLabel
        label="Periode"
        name="periode"
        options={[
          { value: 'day', label: 'Hari' },
          { value: 'month', label: 'Bulan', disabled: true },
        ]}
        value="day"
        onChange={jest.fn()}
      />,
    )

    expect(screen.getByText('Periode')).toHaveClass('sr-only')
    expect(
      screen.getByRole('radiogroup', { name: 'Periode' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Hari' })).toBeDisabled()
    expect(screen.getByRole('radio', { name: 'Bulan' })).toHaveAttribute(
      'name',
      'periode',
    )
  })
})
