import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { TextField } from '#/components/ui'

describe('TextField', () => {
  it('berlabel, bisa difokus dengan Tab, dan meneruskan props input', async () => {
    const user = userEvent.setup()
    const onChange = jest.fn()

    render(
      <TextField
        autoComplete="username"
        label="Username"
        name="username"
        onChange={onChange}
      />,
    )

    const input = screen.getByLabelText('Username')

    expect(input).toHaveAttribute('name', 'username')
    expect(input).toHaveAttribute('autocomplete', 'username')
    expect(input).not.toHaveAttribute('aria-invalid')
    expect(input).not.toHaveAttribute('aria-describedby')

    await user.tab()

    expect(input).toHaveFocus()

    await user.keyboard('budi')

    expect(input).toHaveValue('budi')
    expect(onChange).toHaveBeenCalledTimes(4)
  })

  it('menautkan hint, error, dan aria-describedby milik pemanggil', () => {
    render(
      <>
        <p id="extra">Catatan tambahan</p>
        <TextField
          aria-describedby="extra"
          error="Username sudah dipakai"
          hint="3–30 karakter"
          id="username"
          label="Username"
        />
      </>,
    )

    const input = screen.getByRole('textbox', { name: 'Username' })

    expect(input).toHaveAttribute('id', 'username')
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(input).toHaveClass('border-red-600')
    expect(input).toHaveAccessibleDescription(
      'Catatan tambahan 3–30 karakter Username sudah dipakai',
    )
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Username sudah dipakai',
    )
  })

  it('error kosong tidak menandai invalid', () => {
    render(<TextField error={null} label="Nama" />)

    expect(screen.getByLabelText('Nama')).not.toHaveAttribute('aria-invalid')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})
