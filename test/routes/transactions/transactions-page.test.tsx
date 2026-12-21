import '../../lib/db/structured-clone'
import 'fake-indexeddb/auto'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { deleteDB } from 'idb'

import { shiftLocalDate } from '#/components/transactions/transaction-values'
import { AuthProvider } from '#/lib/auth/context'
import { authStore, defaultInitState } from '#/lib/auth/store'
import { closeDb } from '#/lib/db/database'
import {
  enqueue,
  listNeedsAttention,
  listOpen,
  markResult,
} from '#/lib/db/outbox'
import { DB_NAME } from '#/lib/db/schema'
import { putMany } from '#/lib/db/stores'
import {
  deleteTransaction,
  recordTransaction,
} from '#/lib/transactions/repository'
import { TransactionsPage } from '#/routes/(authenticated)/transactions/-components/transactions-page'
import { todayIn } from '#/routes/(authenticated)/transactions/-components/history-values'
import type { TransactionDto } from '#/types/api/transaction'

import { makeSession } from '../../lib/auth/fixtures'
import {
  makeAccount,
  makeCategory,
  makeDraft,
  makeTransaction,
  makeTransactionInput,
} from '../../lib/transactions/fixtures'

const mockApi = { get: jest.fn() }

jest.mock('#/lib/axios', () => ({
  api: { get: (...args: Array<unknown>) => mockApi.get(...args) },
}))

const accounts = [
  makeAccount(),
  makeAccount({ id: 'acc-2', name: 'BCA', type: 'bank' }),
]
const categories = [
  makeCategory(),
  makeCategory({ id: 'cat-2', name: 'Transport' }),
  makeCategory({ id: 'cat-3', name: 'Hiburan' }),
]

const today = todayIn('Asia/Jakarta')
const yesterday = shiftLocalDate(today, -1)

function mirror(overrides: Partial<TransactionDto>) {
  return makeTransaction({ occurredOn: today, ...overrides })
}

async function seed(...rows: Array<TransactionDto>) {
  await putMany('transactions', rows)
}

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  })

  return render(
    <AuthProvider>
      <QueryClientProvider client={client}>
        <TransactionsPage />
      </QueryClientProvider>
    </AuthProvider>,
  )
}

// Hasil `rejected` seperti yang ditulis runner: pesan sudah dalam Bahasa Indonesia.
async function reject(clientId: string, error: string) {
  await markResult([{ clientId, status: 'rejected', error }])
}

const sheet = () => screen.getByRole('dialog')

beforeEach(() => {
  authStore.setState(defaultInitState)
  authStore.getState().setSession(makeSession('access'))
  mockApi.get.mockImplementation((url: string) =>
    Promise.resolve({
      data: { data: url === '/accounts' ? accounts : categories },
    }),
  )
})

afterEach(async () => {
  jest.restoreAllMocks()
  mockApi.get.mockReset()
  await closeDb()
  await deleteDB(DB_NAME)
})

describe('TransactionsPage — daftar', () => {
  it('belum ada transaksi: state kosong', async () => {
    renderPage()

    expect(
      await screen.findByRole('heading', { name: 'Belum ada transaksi' }),
    ).toBeInTheDocument()
  })

  it('per hari, terbaru dulu, dengan total keluar yang tidak menghitung pemasukan', async () => {
    await seed(
      mirror({ id: 'a', amount: 20_000 }),
      mirror({
        id: 'b',
        amount: 5_000,
        categoryId: 'cat-2',
        occurredAt: '2026-12-21T12:00:00+07:00',
      }),
      mirror({
        id: 'c',
        type: 'income',
        categoryId: null,
        amount: 100_000,
        note: 'gaji',
      }),
      mirror({ id: 'd', amount: 7_000, occurredOn: yesterday }),
    )

    renderPage()

    const headings = await screen.findAllByRole('heading', { level: 2 })

    expect(headings.map((heading) => heading.textContent)).toEqual([
      expect.stringMatching(/^Hari ini, /),
      expect.stringMatching(/^Kemarin, /),
    ])

    const todaySection = headings[0].closest('section') as HTMLElement
    const yesterdaySection = headings[1].closest('section') as HTMLElement

    expect(within(todaySection).getByText('Keluar Rp 25.000')).toBeVisible()
    expect(within(todaySection).getAllByRole('button')).toHaveLength(3)
    expect(
      within(todaySection).getByRole('button', { name: /Pemasukan.*gaji/ }),
    ).toHaveTextContent('+Rp 100.000')
    expect(within(yesterdaySection).getByText('Keluar Rp 7.000')).toBeVisible()
  })

  it('lencana sinkron per baris: pending untuk catatan lokal, tidak ada untuk yang tersinkron', async () => {
    await seed(mirror({ id: 'synced', categoryId: 'cat-2' }))
    await recordTransaction(makeDraft({ amount: 12_000, occurredOn: today }))

    renderPage()

    const local = await screen.findByRole('button', { name: /12\.000/ })

    expect(within(local).getByText('Belum tersinkron')).toBeVisible()
    expect(
      within(screen.getByRole('button', { name: /Transport/ })).queryByText(
        /tersinkron|Bentrok|Ditolak/,
      ),
    ).not.toBeInTheDocument()
  })

  it('filter akun dan kategori di klien; filter tanpa hasil bisa dihapus', async () => {
    const user = userEvent.setup()

    await seed(
      mirror({ id: 'a', accountId: 'acc-1', categoryId: 'cat-1' }),
      mirror({ id: 'b', accountId: 'acc-2', categoryId: 'cat-2' }),
    )
    renderPage()

    await screen.findByRole('button', { name: /Makan/ })
    await waitFor(() => expect(screen.getByLabelText('Akun')).toBeEnabled())
    await user.selectOptions(screen.getByLabelText('Akun'), 'BCA')

    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: /Makan/ }),
      ).not.toBeInTheDocument(),
    )
    expect(screen.getByRole('button', { name: /Transport/ })).toBeVisible()

    await user.selectOptions(screen.getByLabelText('Kategori'), 'Hiburan')
    expect(
      await screen.findByRole('heading', { name: 'Tidak ada yang cocok' }),
    ).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'Hapus filter' }))
    expect(await screen.findAllByRole('button', { name: /Rp/ })).toHaveLength(2)
  })

  it('menampilkan sebagian dulu, sisanya lewat tombol, tanpa memecah satu hari', async () => {
    const user = userEvent.setup()

    await seed(
      ...Array.from({ length: 100 }, (_, index) =>
        mirror({ id: `t-${index}`, amount: 1_000 }),
      ),
      mirror({ id: 'old', amount: 7_000, occurredOn: yesterday }),
    )
    renderPage()

    expect(await screen.findByText('Keluar Rp 100.000')).toBeVisible()
    expect(screen.queryByText('Keluar Rp 7.000')).not.toBeInTheDocument()

    await user.click(
      screen.getByRole('button', { name: 'Tampilkan lebih banyak' }),
    )

    expect(await screen.findByText('Keluar Rp 7.000')).toBeVisible()
    expect(
      screen.queryByRole('button', { name: 'Tampilkan lebih banyak' }),
    ).not.toBeInTheDocument()
  })

  it('offline: pemberitahuan, daftar tetap terbaca dari perangkat', async () => {
    jest.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    await seed(mirror({ id: 'a' }))

    renderPage()

    expect(await screen.findByText(/Kamu sedang offline/)).toBeVisible()
    expect(await screen.findByRole('button', { name: /10\.000/ })).toBeVisible()
  })
})

describe('TransactionsPage — ubah dan hapus', () => {
  it('ubah lewat sheet: tersimpan lokal sebagai update, baris berstatus belum tersinkron', async () => {
    const user = userEvent.setup()

    await seed(mirror({ id: 'tx-1', version: 3, amount: 20_000 }))
    renderPage()

    await user.click(await screen.findByRole('button', { name: /Makan/ }))
    expect(within(sheet()).getByRole('status')).toHaveTextContent('Rp 20.000')
    expect(within(sheet()).getByRole('radio', { name: 'Makan' })).toBeChecked()

    await user.click(within(sheet()).getByRole('radio', { name: 'Transport' }))
    await user.click(
      within(sheet()).getByRole('button', { name: 'Simpan perubahan' }),
    )

    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    )

    const row = await screen.findByRole('button', { name: /Transport/ })

    expect(within(row).getByText('Belum tersinkron')).toBeVisible()
    expect(await listOpen()).toEqual([
      expect.objectContaining({
        id: 'tx-1',
        baseVersion: 3,
        data: expect.objectContaining({ categoryId: 'cat-2', amount: 20_000 }),
      }),
    ])
  })

  it('catatan lokal yang belum terkirim diubah di tempat, tanpa operasi baru', async () => {
    const user = userEvent.setup()
    const id = await recordTransaction(
      makeDraft({ amount: 12_000, occurredOn: today }),
    )

    renderPage()

    await user.click(await screen.findByRole('button', { name: /12\.000/ }))
    await user.click(within(sheet()).getByRole('radio', { name: 'Hiburan' }))
    await user.click(
      within(sheet()).getByRole('button', { name: 'Simpan perubahan' }),
    )

    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    )

    const open = await listOpen()

    expect(open).toHaveLength(1)
    expect(open[0]).toMatchObject({
      id,
      baseVersion: null,
      data: { categoryId: 'cat-3' },
    })
  })

  it('hapus: konfirmasi dulu, lalu baris hilang dan delete antre', async () => {
    const user = userEvent.setup()

    await seed(mirror({ id: 'tx-1', version: 2 }))
    renderPage()

    await user.click(await screen.findByRole('button', { name: /Makan/ }))
    await user.click(
      within(sheet()).getByRole('button', { name: 'Hapus transaksi' }),
    )

    const confirm = screen.getByRole('alertdialog')

    expect(confirm).toHaveTextContent('Hapus transaksi ini?')
    // Batal tidak menghapus apa pun.
    await user.click(within(confirm).getByRole('button', { name: 'Batal' }))
    expect(await listOpen()).toEqual([])

    await user.click(
      within(sheet()).getByRole('button', { name: 'Hapus transaksi' }),
    )
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', {
        name: 'Hapus',
      }),
    )

    expect(
      await screen.findByRole('heading', { name: 'Belum ada transaksi' }),
    ).toBeVisible()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(await listOpen()).toEqual([
      expect.objectContaining({ id: 'tx-1', deleted: true, baseVersion: 2 }),
    ])
  })

  it('gagal menyimpan (transaksi sudah hilang): pesan di form, sheet tetap terbuka', async () => {
    const user = userEvent.setup()
    const id = await recordTransaction(
      makeDraft({ amount: 12_000, occurredOn: today }),
    )

    renderPage()

    await user.click(await screen.findByRole('button', { name: /12\.000/ }))
    // Transaksi dibuang dari tempat lain selagi sheet terbuka.
    await act(async () => {
      await deleteTransaction(id)
    })
    await user.click(
      within(sheet()).getByRole('button', { name: 'Simpan perubahan' }),
    )

    expect(await within(sheet()).findByRole('alert')).toHaveTextContent(
      /belum bisa disimpan/,
    )
  })

  it('transfer: ringkasan baca-saja tanpa form, tetap bisa dihapus', async () => {
    const user = userEvent.setup()

    await seed(
      mirror({
        id: 'tf',
        type: 'transfer',
        categoryId: null,
        toAccountId: 'acc-2',
        amount: 50_000,
      }),
    )
    renderPage()

    await user.click(await screen.findByRole('button', { name: /Transfer/ }))

    expect(within(sheet()).getByText(/belum bisa diubah di sini/)).toBeVisible()
    expect(
      within(sheet()).queryByRole('button', { name: 'Simpan perubahan' }),
    ).not.toBeInTheDocument()

    await user.click(
      within(sheet()).getByRole('button', { name: 'Hapus transaksi' }),
    )
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', {
        name: 'Hapus',
      }),
    )

    expect(await listOpen()).toEqual([
      expect.objectContaining({ id: 'tf', deleted: true }),
    ])
  })
})

describe('TransactionsPage — conflict dan rejected', () => {
  it('conflict: versi server dipakai; "Terima versi server" menutup catatan', async () => {
    const user = userEvent.setup()

    await seed(mirror({ id: 'tx-1', version: 4, amount: 30_000 }))

    const lost = await enqueue({
      entity: 'transaction',
      id: 'tx-1',
      baseVersion: 3,
      data: makeTransactionInput({ amount: 99_000, occurredOn: today }),
    })

    await markResult([{ clientId: lost.clientId, status: 'conflict' }])
    renderPage()

    const row = await screen.findByRole('button', { name: /30\.000/ })

    expect(within(row).getByText('Bentrok')).toBeVisible()
    expect(
      screen.getByText('Diubah di perangkat lain; versi server dipakai.'),
    ).toBeVisible()

    await user.click(
      screen.getByRole('button', { name: 'Terima versi server' }),
    )

    await waitFor(() =>
      expect(
        screen.queryByText('Diubah di perangkat lain; versi server dipakai.'),
      ).not.toBeInTheDocument(),
    )
    expect(await listNeedsAttention()).toEqual([])
    expect(screen.getByRole('button', { name: /30\.000/ })).toBeVisible()
  })

  it('conflict pada transaksi yang dihapus di perangkat lain: bukan tombol, hanya Tutup', async () => {
    const user = userEvent.setup()

    await seed(
      mirror({
        id: 'tx-1',
        version: 5,
        deletedAt: '2026-12-21T05:00:00.000Z',
      }),
    )

    const lost = await enqueue({
      entity: 'transaction',
      id: 'tx-1',
      baseVersion: 3,
      data: makeTransactionInput({ occurredOn: today }),
    })

    await markResult([{ clientId: lost.clientId, status: 'conflict' }])
    renderPage()

    expect(
      await screen.findByText(
        'Dihapus di perangkat lain; perubahanmu tidak dipakai.',
      ),
    ).toBeVisible()
    // Baris yang sudah dihapus tidak bisa dibuka untuk diubah.
    expect(
      screen.queryByRole('button', { name: /Makan/ }),
    ).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Tutup' }))

    expect(
      await screen.findByRole('heading', { name: 'Belum ada transaksi' }),
    ).toBeVisible()
  })

  it('rejected: pesan dari server; "Perbaiki" membuka isi yang ditolak dan mengirim ulang', async () => {
    const user = userEvent.setup()

    await seed(mirror({ id: 'tx-1', version: 1, amount: 20_000 }))

    const bad = await enqueue({
      entity: 'transaction',
      id: 'tx-1',
      baseVersion: 1,
      data: makeTransactionInput({ amount: 99_000, occurredOn: today }),
    })

    await reject(bad.clientId, 'Kategori tidak ditemukan.')
    renderPage()

    const row = await screen.findByRole('button', { name: /20\.000/ })

    expect(within(row).getByText('Ditolak')).toBeVisible()
    expect(screen.getByText('Kategori tidak ditemukan.')).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'Perbaiki' }))

    // Form berisi perubahan yang ditolak (99.000), bukan versi server.
    expect(within(sheet()).getByRole('status')).toHaveTextContent('Rp 99.000')
    expect(
      within(sheet()).getByRole('heading', { name: 'Perbaiki transaksi' }),
    ).toBeVisible()

    await user.click(within(sheet()).getByRole('radio', { name: 'Transport' }))
    await user.click(
      within(sheet()).getByRole('button', { name: 'Simpan perubahan' }),
    )

    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    )
    expect(await listNeedsAttention()).toEqual([])
    expect(await listOpen()).toEqual([
      expect.objectContaining({
        id: 'tx-1',
        baseVersion: 1,
        data: expect.objectContaining({ amount: 99_000, categoryId: 'cat-2' }),
      }),
    ])
    expect(screen.queryByText('Kategori tidak ditemukan.')).toBeNull()
  })

  it('rejected pada catatan baru yang tak pernah sampai: tampil lokal, "Buang" menghilangkannya', async () => {
    const user = userEvent.setup()
    const create = await enqueue({
      entity: 'transaction',
      id: 'tx-9',
      baseVersion: null,
      data: makeTransactionInput({ amount: 8_000, occurredOn: today }),
    })

    await reject(create.clientId, 'Akun tidak ditemukan.')
    renderPage()

    const row = await screen.findByRole('button', { name: /8\.000/ })

    expect(within(row).getByText('Ditolak')).toBeVisible()
    expect(screen.getByText('Akun tidak ditemukan.')).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'Buang' }))

    expect(
      await screen.findByRole('heading', { name: 'Belum ada transaksi' }),
    ).toBeVisible()
    expect(await listNeedsAttention()).toEqual([])
    expect(await listOpen()).toEqual([])
  })

  it('rejected pada hapus: "Coba lagi" mengantre ulang hapus, tanpa "Perbaiki"', async () => {
    const user = userEvent.setup()

    await seed(mirror({ id: 'tx-1', version: 2 }))

    const del = await enqueue({
      entity: 'transaction',
      id: 'tx-1',
      baseVersion: 2,
      deleted: true,
    })

    await reject(del.clientId, 'Transaksi tidak ditemukan.')
    renderPage()

    expect(await screen.findByText('Transaksi tidak ditemukan.')).toBeVisible()
    expect(
      screen.queryByRole('button', { name: 'Perbaiki' }),
    ).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Coba lagi' }))

    expect(
      await screen.findByRole('heading', { name: 'Belum ada transaksi' }),
    ).toBeVisible()
    expect(await listNeedsAttention()).toEqual([])
    expect(await listOpen()).toEqual([
      expect.objectContaining({ id: 'tx-1', deleted: true, baseVersion: 2 }),
    ])
  })

  it('rejected pada transfer: hanya "Buang" (form belum menanganinya)', async () => {
    await seed(
      mirror({
        id: 'tf',
        type: 'transfer',
        categoryId: null,
        toAccountId: 'acc-2',
        version: 1,
      }),
    )

    const bad = await enqueue({
      entity: 'transaction',
      id: 'tf',
      baseVersion: 1,
      data: makeTransactionInput({
        type: 'transfer',
        categoryId: null,
        toAccountId: 'acc-2',
        amount: 1,
        occurredOn: today,
      }),
    })

    await reject(bad.clientId, 'Akun tujuan tidak ditemukan.')
    renderPage()

    expect(await screen.findByRole('button', { name: 'Buang' })).toBeVisible()
    expect(
      screen.queryByRole('button', { name: 'Perbaiki' }),
    ).not.toBeInTheDocument()
  })
})
