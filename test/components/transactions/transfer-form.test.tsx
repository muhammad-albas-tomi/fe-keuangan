import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { UserEvent } from '@testing-library/user-event'

import { TransferForm } from '#/components/transactions/transfer-form'
import type { TransferFormProps } from '#/components/transactions/transfer-form'

import { makeAccount } from '../../lib/accounts/fixtures'

const TODAY = '2026-12-21'
const DOMPET = makeAccount({ id: 'dompet', name: 'Dompet' })
const BCA = makeAccount({ id: 'bca', name: 'BCA', type: 'bank', icon: 'bank' })
const DANA = makeAccount({ id: 'dana', name: 'Dana', type: 'ewallet' })
const OLD = makeAccount({
  id: 'old',
  name: 'Lama',
  archivedAt: '2026-12-01T00:00:00.000Z',
})

function setup(props: Partial<TransferFormProps> = {}) {
  const onSubmit = jest.fn()
  const user = userEvent.setup()

  render(
    <TransferForm
      accounts={[DOMPET, BCA]}
      today={TODAY}
      onSubmit={onSubmit}
      {...props}
    />,
  )

  return { user, onSubmit }
}

async function typeAmount(user: UserEvent, digits: string) {
  for (const digit of digits) {
    await user.click(screen.getByRole('button', { name: digit }))
  }
}

const group = (name: string) => screen.getByRole('radiogroup', { name })

describe('TransferForm', () => {
  it('dua akun aktif: asal dan tujuan terisi otomatis, nominal + Transfer cukup', async () => {
    const { user, onSubmit } = setup()

    await typeAmount(user, '15')
    await user.click(screen.getByRole('button', { name: '000' }))
    await user.click(screen.getByRole('button', { name: 'Transfer' }))

    expect(onSubmit).toHaveBeenCalledWith({
      type: 'transfer',
      source: 'manual',
      accountId: 'dompet',
      toAccountId: 'bca',
      categoryId: null,
      amount: 15_000,
      occurredOn: TODAY,
      note: null,
    })
  })

  it('akun asal tidak ditawarkan sebagai tujuan; akun diarsipkan tidak ditawarkan', async () => {
    const { user } = setup({ accounts: [DOMPET, BCA, DANA, OLD] })

    expect(
      within(group('Ke')).queryByRole('radio', { name: 'Dompet' }),
    ).toBeNull()
    expect(
      within(group('Ke')).queryByRole('radio', { name: 'Lama' }),
    ).toBeNull()
    expect(
      within(group('Dari')).queryByRole('radio', { name: 'Lama' }),
    ).toBeNull()

    // Dengan tiga akun, tujuan harus dipilih sendiri.
    await typeAmount(user, '5')
    await user.click(screen.getByRole('button', { name: 'Transfer' }))

    expect(screen.getByText('Pilih akun tujuan.')).toBeInTheDocument()
  })

  it('mengganti asal ke akun yang sudah dipilih sebagai tujuan mengosongkan tujuan', async () => {
    const { user, onSubmit } = setup({ accounts: [DOMPET, BCA, DANA] })

    await user.click(within(group('Ke')).getByRole('radio', { name: 'BCA' }))
    await user.click(within(group('Dari')).getByRole('radio', { name: 'BCA' }))

    expect(
      within(group('Ke')).getByRole('radio', { name: 'Dompet' }),
    ).not.toBeChecked()
    expect(
      within(group('Ke')).getByRole('radio', { name: 'Dana' }),
    ).not.toBeChecked()

    await typeAmount(user, '5')
    await user.click(screen.getByRole('button', { name: 'Transfer' }))

    expect(onSubmit).not.toHaveBeenCalled()
    expect(screen.getByText('Pilih akun tujuan.')).toBeInTheDocument()
  })

  it('nominal kosong: pesan di tampilan nominal dan tidak mengirim', async () => {
    const { user, onSubmit } = setup()

    await user.click(screen.getByRole('button', { name: 'Transfer' }))

    expect(screen.getByRole('alert')).toHaveTextContent('Isi nominalnya dulu.')
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('tanggal tidak valid membuka bagian Detail dan menampilkan galatnya', async () => {
    const { user, onSubmit } = setup()

    await typeAmount(user, '5')
    await user.click(screen.getByText('Detail'))

    const date = screen.getByLabelText('Tanggal')

    await user.clear(date)
    await user.click(screen.getByRole('button', { name: 'Transfer' }))

    expect(onSubmit).not.toHaveBeenCalled()
    expect(date).toBeInvalid()
  })

  it('terkunci selama onSubmit berjalan: ketukan ganda mengirim sekali', async () => {
    let finish: () => void = () => undefined
    const onSubmit = jest.fn(
      () => new Promise<void>((resolve) => (finish = resolve)),
    )
    const { user } = setup({ onSubmit })

    await typeAmount(user, '5')

    const submit = screen.getByRole('button', { name: 'Transfer' })

    await user.click(submit)
    await user.click(screen.getByRole('button', { name: /Menyimpan/ }))

    expect(onSubmit).toHaveBeenCalledTimes(1)
    finish()
  })

  it('menampilkan error dari pemanggil', () => {
    setup({ error: 'Transfer belum bisa disimpan.' })

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Transfer belum bisa disimpan.',
    )
  })
})
