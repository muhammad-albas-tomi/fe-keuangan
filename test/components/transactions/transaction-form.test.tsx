import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { UserEvent } from '@testing-library/user-event'

import { TransactionForm } from '#/components/transactions/transaction-form'
import type { TransactionFormProps } from '#/components/transactions/transaction-form'

import { makeAccount } from '../../lib/accounts/fixtures'
import { makeCategory } from '../../lib/categories/fixtures'

const TODAY = '2026-12-21'
// 02:30Z = 09:30 WIB.
const NOW = new Date('2026-12-21T02:30:00.000Z')

const ACCOUNTS = [
  makeAccount({ id: 'dompet', name: 'Dompet' }),
  makeAccount({ id: 'bca', name: 'BCA', type: 'bank', icon: 'bank' }),
]
const CATEGORIES = [
  makeCategory({ id: 'makan', name: 'Makan' }),
  makeCategory({ id: 'bensin', name: 'Bensin' }),
]

function setup(props: Partial<TransactionFormProps> = {}) {
  const onSubmit = jest.fn()
  const user = userEvent.setup()

  render(
    <TransactionForm
      accounts={ACCOUNTS}
      categories={CATEGORIES}
      now={() => NOW}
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

beforeEach(() => {
  jest.spyOn(Date.prototype, 'getTimezoneOffset').mockReturnValue(-420)
})

afterEach(() => jest.restoreAllMocks())

describe('TransactionForm', () => {
  it('setelah nominal diketik, kategori (1) + Simpan (2) cukup untuk mengirim', async () => {
    const { user, onSubmit } = setup()

    await typeAmount(user, '15')
    await user.click(screen.getByRole('button', { name: '000' }))

    // Setelah nominal selesai: tepat dua ketukan (kategori, Simpan).
    await user.click(screen.getByRole('radio', { name: 'Makan' }))
    await user.click(screen.getByRole('button', { name: 'Simpan' }))

    expect(onSubmit).toHaveBeenCalledTimes(1)
    expect(onSubmit).toHaveBeenCalledWith({
      type: 'expense',
      source: 'manual',
      accountId: 'dompet',
      toAccountId: null,
      categoryId: 'makan',
      amount: 15_000,
      occurredOn: TODAY,
      occurredAt: '2026-12-21T09:30:00.000+07:00',
      note: null,
    })
  })

  it('kategori dengan jatah habis ditandai dan tetap bisa dicatat', async () => {
    const { user, onSubmit } = setup({
      exhaustedCategoryIds: new Set(['makan']),
    })

    await typeAmount(user, '15')
    await user.click(screen.getByRole('button', { name: '000' }))
    await user.click(screen.getByRole('radio', { name: 'Makan Jatah habis' }))
    await user.click(screen.getByRole('button', { name: 'Simpan' }))

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ categoryId: 'makan', amount: 15_000 }),
    )
  })

  it('pintasan mengisi nominal sehingga cukup 3 ketukan dari awal', async () => {
    const { user, onSubmit } = setup()

    await user.click(screen.getByRole('button', { name: /^20rb/ }))
    await user.click(screen.getByRole('radio', { name: 'Bensin' }))
    await user.click(screen.getByRole('button', { name: 'Simpan' }))

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 20_000, categoryId: 'bensin' }),
    )
    expect(screen.getByRole('status')).toHaveTextContent('Rp 20.000')
  })

  it('akun awal mengikuti akun terakhir dipakai dan bisa diganti', async () => {
    const { user, onSubmit } = setup({ lastUsedAccountId: 'bca' })

    expect(screen.getByRole('radio', { name: 'BCA' })).toBeChecked()

    await user.click(screen.getByRole('radio', { name: 'Dompet' }))
    await user.click(screen.getByRole('button', { name: /^5rb/ }))
    await user.click(screen.getByRole('radio', { name: 'Makan' }))
    await user.click(screen.getByRole('button', { name: 'Simpan' }))

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ accountId: 'dompet' }),
    )
  })

  it('kategori terakhir dipakai paling depan tetapi tidak dipilih otomatis', () => {
    setup({ lastUsedCategoryId: 'bensin' })

    const radios = screen.getAllByRole('radio', { name: /Makan|Bensin/ })

    expect(radios[0]).toHaveAccessibleName('Bensin')
    expect(radios[0]).not.toBeChecked()
  })

  it('pemasukan: tanpa kategori, categoryId null', async () => {
    const { user, onSubmit } = setup()

    await user.click(screen.getByRole('radio', { name: 'Pemasukan' }))

    expect(
      screen.queryByRole('radiogroup', { name: 'Kategori' }),
    ).not.toBeInTheDocument()
    expect(screen.getByRole('radiogroup', { name: 'Masuk ke' })).toBeVisible()

    await user.click(screen.getByRole('button', { name: /^50rb/ }))
    await user.click(screen.getByRole('button', { name: 'Simpan' }))

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'income',
        categoryId: null,
        amount: 50_000,
      }),
    )
  })

  it('berpindah ke pemasukan membuang kategori yang sudah dipilih', async () => {
    const { user, onSubmit } = setup()

    await user.click(screen.getByRole('radio', { name: 'Makan' }))
    await user.click(screen.getByRole('radio', { name: 'Pemasukan' }))
    await user.click(screen.getByRole('radio', { name: 'Pengeluaran' }))

    expect(screen.getByRole('radio', { name: 'Makan' })).not.toBeChecked()

    await user.click(screen.getByRole('button', { name: /^5rb/ }))
    await user.click(screen.getByRole('button', { name: 'Simpan' }))

    expect(onSubmit).not.toHaveBeenCalled()
    expect(screen.getByText('Pilih kategorinya.')).toBeInTheDocument()
  })

  it('tanpa nominal dan kategori: galat tampil dan tidak mengirim', async () => {
    const { user, onSubmit } = setup()

    await user.click(screen.getByRole('button', { name: 'Simpan' }))

    expect(onSubmit).not.toHaveBeenCalled()
    expect(screen.getByText('Isi nominalnya dulu.')).toBeInTheDocument()
    expect(screen.getByText('Pilih kategorinya.')).toBeInTheDocument()
  })

  it('galat nominal hilang setelah angka diisi', async () => {
    const { user } = setup()

    await user.click(screen.getByRole('button', { name: 'Simpan' }))
    await user.click(screen.getByRole('button', { name: '7' }))

    expect(screen.queryByText('Isi nominalnya dulu.')).not.toBeInTheDocument()
    expect(screen.getByText('Pilih kategorinya.')).toBeInTheDocument()
  })

  it('tanpa akun aktif: pemberitahuan dan tidak bisa mengirim', async () => {
    const { user, onSubmit } = setup({ accounts: [] })

    expect(screen.getByText(/Belum ada akun/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /^5rb/ }))
    await user.click(screen.getByRole('radio', { name: 'Makan' }))
    await user.click(screen.getByRole('button', { name: 'Simpan' }))

    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('detail terlipat; tanggal bisa diubah ke kemarin dan catatan di-trim', async () => {
    const { user, onSubmit } = setup()

    await user.click(screen.getByText('Detail'))
    fireEvent.change(screen.getByLabelText('Tanggal'), {
      target: { value: '2026-12-20' },
    })
    await user.type(screen.getByLabelText('Catatan'), '  Warteg  ')
    await user.click(screen.getByRole('button', { name: /^5rb/ }))
    await user.click(screen.getByRole('radio', { name: 'Makan' }))
    await user.click(screen.getByRole('button', { name: 'Simpan' }))

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ occurredOn: '2026-12-20', note: 'Warteg' }),
    )
  })

  it('tanggal lusa ditolak dan bagian Detail dibuka untuk menampilkan galatnya', async () => {
    const { user, onSubmit } = setup()

    await user.click(screen.getByText('Detail'))
    fireEvent.change(screen.getByLabelText('Tanggal'), {
      target: { value: '2026-12-23' },
    })
    // Lipat lagi: galat harus membukanya kembali.
    await user.click(screen.getByText('Detail'))
    await user.click(screen.getByRole('button', { name: /^5rb/ }))
    await user.click(screen.getByRole('radio', { name: 'Makan' }))
    await user.click(screen.getByRole('button', { name: 'Simpan' }))

    expect(onSubmit).not.toHaveBeenCalled()
    expect(
      await screen.findByText('Tanggal tidak boleh lebih dari besok.'),
    ).toBeVisible()
  })

  it('batas tanggal input: sampai besok, sejak 2000', async () => {
    const { user } = setup()

    await user.click(screen.getByText('Detail'))

    const date = screen.getByLabelText('Tanggal')

    expect(date).toHaveAttribute('max', '2026-12-22')
    expect(date).toHaveAttribute('min', '2000-01-01')
    expect(date).toHaveValue(TODAY)
  })

  it('mengubah transaksi: nilai awal terisi dan occurredAt asli dipertahankan', async () => {
    const { user, onSubmit } = setup({
      initial: {
        type: 'expense',
        accountId: 'bca',
        categoryId: 'bensin',
        amount: 35_000,
        occurredOn: '2026-12-19',
        occurredAt: '2026-12-19T18:05:00.000+07:00',
        note: 'Pertalite',
      },
      submitLabel: 'Simpan perubahan',
    })

    expect(screen.getByRole('status')).toHaveTextContent('Rp 35.000')
    expect(screen.getByRole('radio', { name: 'BCA' })).toBeChecked()
    expect(screen.getByRole('radio', { name: 'Bensin' })).toBeChecked()

    await user.click(
      screen.getByRole('button', { name: 'Hapus angka terakhir' }),
    )
    await user.click(screen.getByRole('button', { name: 'Simpan perubahan' }))

    expect(onSubmit).toHaveBeenCalledWith({
      type: 'expense',
      source: 'manual',
      accountId: 'bca',
      toAccountId: null,
      categoryId: 'bensin',
      amount: 3500,
      occurredOn: '2026-12-19',
      occurredAt: '2026-12-19T18:05:00.000+07:00',
      note: 'Pertalite',
    })
  })

  it('kirim ganda dalam satu tick hanya mengirim sekali', async () => {
    const { user, onSubmit } = setup()

    onSubmit.mockReturnValue(new Promise(() => undefined))

    await user.click(screen.getByRole('button', { name: /^5rb/ }))
    await user.click(screen.getByRole('radio', { name: 'Makan' }))

    const form = screen.getByRole('button', { name: 'Simpan' }).closest('form')

    fireEvent.submit(form as HTMLFormElement)
    fireEvent.submit(form as HTMLFormElement)

    expect(onSubmit).toHaveBeenCalledTimes(1)
    expect(
      await screen.findByRole('button', { name: 'Menyimpan...' }),
    ).toBeDisabled()
  })

  it('form terbuka lagi setelah onSubmit selesai (mis. gagal disimpan)', async () => {
    let finish: () => void = () => undefined
    const promise = new Promise<void>((resolve) => {
      finish = resolve
    })
    const { user, onSubmit } = setup()

    onSubmit.mockReturnValueOnce(promise)

    await user.click(screen.getByRole('button', { name: /^5rb/ }))
    await user.click(screen.getByRole('radio', { name: 'Makan' }))
    await user.click(screen.getByRole('button', { name: 'Simpan' }))

    expect(screen.getByRole('button', { name: '1' })).toBeDisabled()

    finish()

    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Simpan' })).toBeEnabled(),
    )
    expect(screen.getByRole('button', { name: '1' })).toBeEnabled()

    await user.click(screen.getByRole('button', { name: 'Simpan' }))
    expect(onSubmit).toHaveBeenCalledTimes(2)
  })

  it('galat dari pemanggil tampil sebagai alert', () => {
    setup({ error: 'Gagal menyimpan. Coba lagi.' })

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Gagal menyimpan. Coba lagi.',
    )
  })

  it('Enter di kolom catatan mengirim form seperti Simpan', async () => {
    const { user, onSubmit } = setup()

    await user.click(screen.getByRole('button', { name: /^10rb/ }))
    await user.click(screen.getByRole('radio', { name: 'Makan' }))
    await user.click(screen.getByText('Detail'))
    await user.type(screen.getByLabelText('Catatan'), 'kopi{Enter}')

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 10_000, note: 'kopi' }),
    )
  })
})
