import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { Select } from '#/components/ui'

const OPTIONS = [
  { value: 'cash', label: 'Tunai' },
  { value: 'bank', label: 'Bank' },
  { value: 'old', label: 'Lama', disabled: true },
]

describe('Select', () => {
  it('berlabel, bisa difokus dengan Tab, dan memilih opsi', async () => {
    const user = userEvent.setup()
    const onChange = jest.fn()

    render(
      <Select
        defaultValue=""
        label="Akun"
        options={OPTIONS}
        placeholder="Pilih akun"
        onChange={onChange}
      />,
    )

    const select = screen.getByRole('combobox', { name: 'Akun' })

    expect(
      screen.getByRole('option', { name: 'Pilih akun' }),
    ).not.toBeDisabled()
    expect(screen.getByRole('option', { name: 'Lama' })).toBeDisabled()

    await user.tab()

    expect(select).toHaveFocus()

    await user.selectOptions(select, 'bank')

    expect(select).toHaveValue('bank')
    expect(onChange).toHaveBeenCalledTimes(1)
  })

  it('placeholder tidak bisa dipilih ulang saat required', () => {
    render(
      <Select
        required
        defaultValue=""
        label="Akun"
        options={OPTIONS}
        placeholder="Pilih akun"
      />,
    )

    expect(screen.getByRole('option', { name: 'Pilih akun' })).toBeDisabled()
  })

  it('tanpa placeholder hanya berisi opsi; error ditautkan', () => {
    render(
      <Select
        aria-describedby={undefined}
        error="Akun wajib dipilih"
        label="Akun"
        options={OPTIONS}
      />,
    )

    const select = screen.getByLabelText('Akun')

    expect(screen.getAllByRole('option')).toHaveLength(3)
    expect(select).toHaveAttribute('aria-invalid', 'true')
    expect(select).toHaveAccessibleDescription('Akun wajib dipilih')
  })
})
