import '../../lib/db/structured-clone'
import 'fake-indexeddb/auto'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { deleteDB } from 'idb'

import { closeDb } from '#/lib/db/database'
import { DB_NAME } from '#/lib/db/schema'
import { getAll, replaceAll } from '#/lib/db/stores'
import { AccountsPage } from '#/routes/(authenticated)/accounts/-components/accounts-page'
import type { AccountDto } from '#/types/api/account'

import {
  apiError,
  makeAccount,
  networkApiError,
} from '../../lib/accounts/fixtures'

const mockApi = { get: jest.fn(), post: jest.fn(), patch: jest.fn() }

jest.mock('#/lib/axios', () => ({
  api: {
    get: (...args: Array<unknown>) => mockApi.get(...args),
    post: (...args: Array<unknown>) => mockApi.post(...args),
    patch: (...args: Array<unknown>) => mockApi.patch(...args),
  },
}))

// Testing Library menormalkan nbsp menjadi spasi biasa pada teks node.
const rp = (value: string) => `Rp ${value}`

const wallet = makeAccount()
const bca = makeAccount({
  id: 'acc-2',
  name: 'BCA',
  type: 'bank',
  icon: 'bank',
  openingBalance: 2_500_000,
  balance: 2_500_000,
  createdAt: '2026-12-22T03:00:00.000Z',
})
const old = makeAccount({
  id: 'acc-3',
  name: 'Tabungan lama',
  type: 'bank',
  openingBalance: 1_000_000,
  balance: 1_000_000,
  archivedAt: '2026-12-23T03:00:00.000Z',
  createdAt: '2026-12-23T03:00:00.000Z',
})

function serverHas(...accounts: Array<AccountDto>) {
  mockApi.get.mockResolvedValue({ data: { data: accounts } })
}

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  })

  return render(
    <QueryClientProvider client={client}>
      <AccountsPage />
    </QueryClientProvider>,
  )
}

function setOnline(online: boolean) {
  jest.spyOn(navigator, 'onLine', 'get').mockReturnValue(online)
}

const addButton = () => screen.getByRole('button', { name: /Tambah akun/ })

afterEach(async () => {
  jest.restoreAllMocks()
  mockApi.get.mockReset()
  mockApi.post.mockReset()
  mockApi.patch.mockReset()
  await closeDb()
  await deleteDB(DB_NAME)
})

describe('AccountsPage — daftar', () => {
  it('menampilkan total saldo akun aktif dan baris ikon, nama, tipe, saldo', async () => {
    serverHas(wallet, bca, old)

    renderPage()

    expect(await screen.findByText(rp('2.550.000'))).toBeInTheDocument()
    expect(screen.getByText('2 akun aktif')).toBeInTheDocument()

    const row = screen.getByRole('button', { name: /BCA/ })

    expect(within(row).getByText('Bank')).toBeInTheDocument()
    expect(within(row).getByText(rp('2.500.000'))).toBeInTheDocument()
    // Akun diarsipkan tersembunyi sampai toggle dinyalakan.
    expect(screen.queryByText('Tabungan lama')).not.toBeInTheDocument()
  })

  it('toggle menampilkan akun diarsipkan tanpa menambah total', async () => {
    const user = userEvent.setup()

    serverHas(wallet, old)
    renderPage()

    await user.click(
      await screen.findByRole('switch', { name: 'Tampilkan diarsipkan (1)' }),
    )

    const section = screen.getByRole('heading', { name: 'Diarsipkan' })
      .parentElement as HTMLElement

    expect(within(section).getByText('Tabungan lama')).toBeInTheDocument()
    // Total (Rp 50.000) dan saldo baris Dompet; arsip tidak dijumlahkan.
    expect(screen.getAllByText(rp('50.000'))).toHaveLength(2)
    expect(within(section).getByText(rp('1.000.000'))).toBeInTheDocument()
    expect(screen.queryByText(rp('1.050.000'))).not.toBeInTheDocument()
  })

  it('tanpa akun: empty state dengan aksi tambah', async () => {
    serverHas()

    renderPage()

    expect(await screen.findByText('Belum ada akun')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /Tambah akun/ })).toHaveLength(
      2,
    )
  })

  it('semua akun diarsipkan: total nol dan petunjuk', async () => {
    serverHas(old)

    renderPage()

    expect(await screen.findByText(rp('0'))).toBeInTheDocument()
    expect(screen.getByText('Semua akun sedang diarsipkan.')).toBeVisible()
  })

  it('loading: status "Memuat akun"', async () => {
    mockApi.get.mockReturnValue(new Promise(() => undefined))

    renderPage()

    expect(screen.getByRole('status')).toHaveTextContent('Memuat akun')
  })

  it('error server: pesan dan Coba lagi memuat ulang', async () => {
    const user = userEvent.setup()

    mockApi.get.mockRejectedValueOnce(apiError(500, [{ code: 'x' }]))
    serverHas(wallet)
    renderPage()

    expect(
      await screen.findByText('Akun belum bisa dimuat'),
    ).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Coba lagi' }))

    expect(await screen.findByText('Dompet')).toBeInTheDocument()
  })
})

describe('AccountsPage — tambah akun', () => {
  it('mengirim body kontrak, menambah baris, menutup form, dan men-cache', async () => {
    const user = userEvent.setup()
    const created = makeAccount({
      id: 'acc-9',
      name: 'Dana',
      type: 'ewallet',
      icon: 'ewallet',
      openingBalance: 150_000,
      balance: 150_000,
      createdAt: '2026-12-24T03:00:00.000Z',
    })

    serverHas(wallet)
    mockApi.post.mockResolvedValue({ data: { data: created } })
    renderPage()
    await screen.findByText('Dompet')

    await user.click(addButton())

    const dialog = screen.getByRole('dialog', { name: 'Tambah akun' })

    await user.type(within(dialog).getByLabelText('Nama akun'), '  Dana ')
    await user.click(
      within(
        within(dialog).getByRole('radiogroup', { name: 'Tipe' }),
      ).getByRole('radio', { name: 'E-wallet' }),
    )
    await user.type(within(dialog).getByLabelText('Saldo awal'), '150000')
    await user.click(within(dialog).getByRole('button', { name: 'Simpan' }))

    expect(mockApi.post).toHaveBeenCalledWith('/accounts', {
      name: 'Dana',
      type: 'ewallet',
      openingBalance: 150_000,
      icon: 'ewallet',
    })
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    expect(screen.getByText('Dana')).toBeInTheDocument()
    expect(screen.getByText(rp('200.000'))).toBeInTheDocument()
    expect((await getAll('accounts')).map(({ id }) => id)).toContain('acc-9')
  })

  it('ikon pilihan pengguna tidak ikut berubah saat tipe diganti', async () => {
    const user = userEvent.setup()

    serverHas(wallet)
    mockApi.post.mockResolvedValue({ data: { data: wallet } })
    renderPage()
    await screen.findByText('Dompet')

    await user.click(addButton())

    const dialog = screen.getByRole('dialog')
    const icons = within(dialog).getByRole('radiogroup', { name: 'Ikon' })
    const types = within(dialog).getByRole('radiogroup', { name: 'Tipe' })

    // Ikon awal mengikuti tipe.
    expect(
      within(icons).getByRole('radio', { name: 'Uang tunai' }),
    ).toBeChecked()
    await user.click(within(types).getByRole('radio', { name: 'Bank' }))
    expect(within(icons).getByRole('radio', { name: 'Bank' })).toBeChecked()

    await user.click(within(icons).getByRole('radio', { name: 'Brankas' }))
    await user.click(within(types).getByRole('radio', { name: 'E-wallet' }))

    expect(within(icons).getByRole('radio', { name: 'Brankas' })).toBeChecked()

    await user.type(within(dialog).getByLabelText('Nama akun'), 'Simpanan')
    await user.type(within(dialog).getByLabelText('Saldo awal'), '0')
    await user.click(within(dialog).getByRole('button', { name: 'Simpan' }))

    expect(mockApi.post).toHaveBeenCalledWith('/accounts', {
      name: 'Simpanan',
      type: 'ewallet',
      openingBalance: 0,
      icon: 'safe',
    })
  })

  it('isian tidak valid: pesan per field dan tidak memanggil API', async () => {
    const user = userEvent.setup()

    serverHas(wallet)
    renderPage()
    await screen.findByText('Dompet')

    await user.click(addButton())
    await user.click(screen.getByRole('button', { name: 'Simpan' }))

    expect(screen.getByLabelText('Nama akun')).toHaveAccessibleDescription(
      'Nama wajib diisi.',
    )
    expect(screen.getByLabelText('Saldo awal')).toBeInvalid()
    expect(mockApi.post).not.toHaveBeenCalled()

    // Mengetik membersihkan error field itu.
    await user.type(screen.getByLabelText('Nama akun'), 'D')

    expect(screen.getByLabelText('Nama akun')).not.toBeInvalid()
  })

  it('409 accountNameTaken tampil di field nama dan form tetap terbuka', async () => {
    const user = userEvent.setup()

    serverHas(wallet)
    mockApi.post.mockRejectedValue(
      apiError(409, [{ code: 'accountNameTaken', attr: 'name' }]),
    )
    renderPage()
    await screen.findByText('Dompet')

    await user.click(addButton())
    await user.type(screen.getByLabelText('Nama akun'), 'Dompet')
    await user.type(screen.getByLabelText('Saldo awal'), '1')
    await user.click(screen.getByRole('button', { name: 'Simpan' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Nama akun/dompet sudah dipakai.',
    )
    expect(screen.getByLabelText('Nama akun')).toBeInvalid()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('saldo awal desimal ditolak dengan pesan', async () => {
    const user = userEvent.setup()

    serverHas(wallet)
    renderPage()
    await screen.findByText('Dompet')

    await user.click(addButton())
    await user.type(screen.getByLabelText('Saldo awal'), '1,')

    expect(screen.getByLabelText('Saldo awal')).toHaveAccessibleDescription(
      /tanpa koma/,
    )
  })
})

describe('AccountsPage — ubah dan arsip', () => {
  it('ubah hanya mengirim field yang berubah', async () => {
    const user = userEvent.setup()

    serverHas(wallet, bca)
    mockApi.patch.mockResolvedValue({
      data: { data: { ...wallet, name: 'Dompet harian' } },
    })
    renderPage()

    await user.click(await screen.findByRole('button', { name: /Dompet/ }))

    const dialog = screen.getByRole('dialog', { name: 'Ubah akun' })
    const name = within(dialog).getByLabelText('Nama akun')

    expect(name).toHaveValue('Dompet')
    expect(within(dialog).getByLabelText('Saldo awal')).toHaveValue('50.000')

    await user.clear(name)
    await user.type(name, 'Dompet harian')
    await user.click(within(dialog).getByRole('button', { name: 'Simpan' }))

    expect(mockApi.patch).toHaveBeenCalledWith('/accounts/acc-1', {
      name: 'Dompet harian',
    })
    expect(await screen.findByText('Dompet harian')).toBeInTheDocument()
  })

  it('simpan tanpa perubahan menutup form tanpa memanggil API', async () => {
    const user = userEvent.setup()

    serverHas(wallet)
    renderPage()

    await user.click(await screen.findByRole('button', { name: /Dompet/ }))
    await user.click(screen.getByRole('button', { name: 'Simpan' }))

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    expect(mockApi.patch).not.toHaveBeenCalled()
  })

  it('arsip meminta konfirmasi, lalu akun pindah ke daftar diarsipkan', async () => {
    const user = userEvent.setup()

    serverHas(wallet, bca)
    mockApi.patch.mockResolvedValue({
      data: { data: { ...wallet, archivedAt: '2026-12-25T03:00:00.000Z' } },
    })
    renderPage()

    await user.click(await screen.findByRole('button', { name: /Dompet/ }))
    await user.click(screen.getByRole('button', { name: 'Arsipkan akun' }))

    const confirm = screen.getByRole('alertdialog', {
      name: 'Arsipkan "Dompet"?',
    })

    // Batal tidak mengirim apa pun.
    await user.click(within(confirm).getByRole('button', { name: 'Batal' }))
    expect(mockApi.patch).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Arsipkan akun' }))
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', {
        name: 'Arsipkan',
      }),
    )

    expect(mockApi.patch).toHaveBeenCalledWith('/accounts/acc-1', {
      archived: true,
    })
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    expect(screen.queryByRole('button', { name: /Dompet/ })).toBeNull()
    expect(screen.getByText('1 akun aktif')).toBeInTheDocument()
    expect(
      screen.getByRole('switch', { name: 'Tampilkan diarsipkan (1)' }),
    ).toBeInTheDocument()
  })

  it('buka arsip mengirim archived:false', async () => {
    const user = userEvent.setup()

    serverHas(wallet, old)
    mockApi.patch.mockResolvedValue({
      data: { data: { ...old, archivedAt: null } },
    })
    renderPage()

    await user.click(
      await screen.findByRole('switch', { name: 'Tampilkan diarsipkan (1)' }),
    )
    await user.click(screen.getByRole('button', { name: /Tabungan lama/ }))
    await user.click(screen.getByRole('button', { name: 'Buka arsip' }))
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', {
        name: 'Buka arsip',
      }),
    )

    expect(mockApi.patch).toHaveBeenCalledWith('/accounts/acc-3', {
      archived: false,
    })
    expect(await screen.findByText('2 akun aktif')).toBeInTheDocument()
    expect(screen.getByText(rp('1.050.000'))).toBeInTheDocument()
  })

  it('arsip gagal: dialog konfirmasi tertutup dan pesan tampil di form', async () => {
    const user = userEvent.setup()

    serverHas(wallet)
    mockApi.patch.mockRejectedValue(apiError(404, [{ code: 'notFound' }]))
    renderPage()

    await user.click(await screen.findByRole('button', { name: /Dompet/ }))
    await user.click(screen.getByRole('button', { name: 'Arsipkan akun' }))
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', {
        name: 'Arsipkan',
      }),
    )

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Data tidak ditemukan.',
    )
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  })
})

describe('AccountsPage — offline (A-11)', () => {
  it('offline: daftar dari IndexedDB, baca-saja, tanpa memanggil API', async () => {
    setOnline(false)
    await replaceAll('accounts', [bca, wallet])

    renderPage()

    expect(await screen.findByText('Dompet')).toBeInTheDocument()
    expect(screen.getByText(rp('2.550.000'))).toBeInTheDocument()
    expect(mockApi.get).not.toHaveBeenCalled()
    expect(addButton()).toBeDisabled()
    expect(addButton()).toHaveAccessibleDescription(/sedang offline/)
    // Baris tidak bisa diketuk untuk diubah.
    expect(screen.queryByRole('button', { name: /Dompet/ })).toBeNull()
  })

  it('offline dengan cache kosong: pesan jelas', async () => {
    setOnline(false)

    renderPage()

    expect(
      await screen.findByText('Belum ada data tersimpan'),
    ).toBeInTheDocument()
    expect(addButton()).toBeDisabled()
  })

  it('koneksi kembali: daftar dimuat ulang dari server dan mutasi aktif', async () => {
    setOnline(false)
    await replaceAll('accounts', [wallet])
    serverHas(wallet, bca)

    renderPage()
    await screen.findByText('Dompet')

    setOnline(true)
    act(() => {
      window.dispatchEvent(new Event('online'))
    })

    expect(await screen.findByText('BCA')).toBeInTheDocument()
    expect(addButton()).toBeEnabled()
    expect(screen.getByRole('button', { name: /BCA/ })).toBeInTheDocument()
  })

  it('online tapi server tak terjangkau: cache, mutasi nonaktif, Coba lagi', async () => {
    const user = userEvent.setup()

    await replaceAll('accounts', [wallet])
    mockApi.get.mockRejectedValueOnce(networkApiError())
    serverHas(wallet, bca)

    renderPage()

    expect(
      await screen.findByText(/Server belum bisa dijangkau/),
    ).toBeInTheDocument()
    expect(addButton()).toBeDisabled()

    await user.click(screen.getByRole('button', { name: 'Coba lagi' }))

    expect(await screen.findByText('BCA')).toBeInTheDocument()
    expect(screen.queryByText(/Server belum bisa dijangkau/)).toBeNull()
    expect(addButton()).toBeEnabled()
  })

  it('form terbuka lalu offline: simpan dinonaktifkan dengan pesan', async () => {
    const user = userEvent.setup()

    serverHas(wallet)
    renderPage()
    await screen.findByText('Dompet')
    await user.click(addButton())

    setOnline(false)
    act(() => {
      window.dispatchEvent(new Event('offline'))
    })

    expect(screen.getByRole('button', { name: 'Simpan' })).toBeDisabled()
    expect(
      screen.getByText('Butuh koneksi internet untuk menyimpan.'),
    ).toBeInTheDocument()
  })
})
