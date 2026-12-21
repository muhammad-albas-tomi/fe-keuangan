import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { ListItem } from '#/components/ui'

describe('ListItem', () => {
  it('baris statis tanpa onClick tidak menjadi tombol', () => {
    render(
      <ul>
        <ListItem title="Tunai" />
      </ul>,
    )

    const item = screen.getByRole('listitem')

    expect(item).toHaveTextContent('Tunai')
    expect(within(item).queryByRole('button')).not.toBeInTheDocument()
  })

  it('baris dengan onClick bisa difokus dan diaktifkan dengan keyboard', async () => {
    const user = userEvent.setup()
    const onClick = jest.fn()

    render(
      <ul>
        <ListItem
          className="bg-white"
          leading={<span>💵</span>}
          subtitle="Dompet utama"
          title="Tunai"
          trailing="Rp 15.000"
          onClick={onClick}
        />
      </ul>,
    )

    const row = screen.getByRole('button', {
      name: '💵 Tunai Dompet utama Rp 15.000',
    })

    expect(screen.getByRole('listitem')).toHaveClass('bg-white')

    await user.tab()
    expect(row).toHaveFocus()
    await user.keyboard('{Enter}')

    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('disabled tidak bisa diaktifkan', async () => {
    const user = userEvent.setup()
    const onClick = jest.fn()

    render(
      <ul>
        <ListItem disabled title="Diarsipkan" onClick={onClick} />
      </ul>,
    )

    const row = screen.getByRole('button', { name: 'Diarsipkan' })

    expect(row).toBeDisabled()

    await user.click(row)

    expect(onClick).not.toHaveBeenCalled()
  })
})
