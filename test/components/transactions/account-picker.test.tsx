import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { AccountPicker } from '#/components/transactions/account-picker'

import { makeAccount } from '../../lib/accounts/fixtures'

const ACCOUNTS = [
  makeAccount({ id: 'dompet', name: 'Dompet' }),
  makeAccount({ id: 'bca', name: 'BCA', type: 'bank', icon: 'bank' }),
  makeAccount({
    id: 'lama',
    name: 'Lama',
    archivedAt: '2026-01-01T00:00:00.000Z',
  }),
]

describe('AccountPicker', () => {
  it('menandai akun terpilih dan menyembunyikan akun arsip', () => {
    render(
      <AccountPicker accounts={ACCOUNTS} value="bca" onChange={jest.fn()} />,
    )

    expect(screen.getByRole('radio', { name: 'BCA' })).toBeChecked()
    expect(screen.getByRole('radio', { name: 'Dompet' })).not.toBeChecked()
    expect(
      screen.queryByRole('radio', { name: 'Lama' }),
    ).not.toBeInTheDocument()
  })

  it('satu ketukan berganti akun', async () => {
    const user = userEvent.setup()
    const onChange = jest.fn()

    render(
      <AccountPicker accounts={ACCOUNTS} value="dompet" onChange={onChange} />,
    )
    await user.click(screen.getByRole('radio', { name: 'BCA' }))

    expect(onChange).toHaveBeenCalledWith('bca')
  })

  it('label grup bisa diganti', () => {
    render(
      <AccountPicker
        accounts={ACCOUNTS}
        label="Masuk ke"
        value="dompet"
        onChange={jest.fn()}
      />,
    )

    expect(screen.getByRole('radiogroup', { name: 'Masuk ke' })).toBeVisible()
  })

  it('tanpa akun aktif: pemberitahuan', () => {
    render(
      <AccountPicker
        accounts={[ACCOUNTS[2]]}
        value={null}
        onChange={jest.fn()}
      />,
    )

    expect(screen.getByRole('status')).toHaveTextContent('Belum ada akun')
  })
})
