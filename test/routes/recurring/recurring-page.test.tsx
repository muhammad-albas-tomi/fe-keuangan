import '../../lib/db/structured-clone'
import 'fake-indexeddb/auto'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { UserEvent } from '@testing-library/user-event'
import type {
  AxiosError,
  AxiosResponse,
  InternalAxiosRequestConfig,
} from 'axios'
import { deleteDB } from 'idb'

import { AuthProvider } from '#/lib/auth/context'
import { authStore, defaultInitState } from '#/lib/auth/store'
import { closeDb } from '#/lib/db/database'
import { DB_NAME, RECURRING_LIST_KEY } from '#/lib/db/schema'
import { kvSet } from '#/lib/db/stores'
import { errorMessages } from '#/lib/errors/map'
import { RecurringPage } from '#/routes/(authenticated)/recurring/-components/recurring-page'
import type { RecurringRuleDto } from '#/types/api/recurring'

import { makeAccount } from '../../lib/accounts/fixtures'
import { deferred, httpError, makeUser } from '../../lib/auth/fixtures'
import { makeCategory } from '../../lib/categories/fixtures'
import {
  fieldError,
  item,
  list,
  makeRule,
  networkError,
  ok,
  requests,
  serve,
} from '../../lib/recurring/fixtures'

// Hanya `Date` yang dibekukan: timer asli tetap jalan untuk RQ dan user-event.
const everythingButDate = [
  'hrtime',
  'nextTick',
  'performance',
  'queueMicrotask',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'requestIdleCallback',
  'cancelIdleCallback',
  'setImmediate',
  'clearImmediate',
  'setInterval',
  'clearInterval',
  'setTimeout',
  'clearTimeout',
] as const

// 2026-12-22 10:00 WIB, hari Selasa.
const NOW = new Date('2026-12-22T03:00:00Z')

const ACCOUNTS = [
  makeAccount({ id: 'acc-1', name: 'Dompet' }),
  // Dibuat setelah Dompet: Dompet jadi akun bawaan aturan baru.
  makeAccount({
    id: 'acc-2',
    name: 'BCA',
    type: 'bank',
    createdAt: '2026-12-21T04:00:00.000Z',
  }),
  makeAccount({
    id: 'acc-3',
    name: 'Rekening lama',
    archivedAt: '2026-12-01T03:00:00.000Z',
  }),
]
const CATEGORIES = [
  makeCategory({ id: 'cat-listrik', name: 'Listrik', kind: 'fixed' }),
  makeCategory({ id: 'cat-makan', name: 'Makan' }),
]

const listrik = makeRule({
  id: 'r-listrik',
  name: 'Tagihan listrik',
  startOn: '2026-11-01',
})
const sewa = makeRule({
  id: 'r-sewa',
  name: 'Sewa kos',
  amount: 1_500_000,
  dayOfMonth: 31,
  nextRunOn: '2026-12-31',
  lastRunOn: '2026-11-30',
  lastError: 'categoryNotFound',
})
const kopi = makeRule({
  id: 'r-kopi',
  name: 'Langganan kopi',
  categoryId: 'cat-makan',
  amount: 50_000,
  frequency: 'weekly',
  dayOfWeek: 1,
  dayOfMonth: null,
  nextRunOn: '2026-12-28',
})
const parkir = makeRule({
  id: 'r-parkir',
  name: 'Parkir',
  categoryId: 'cat-makan',
  amount: 5_000,
  frequency: 'daily',
  dayOfMonth: null,
  nextRunOn: '2026-12-23',
})
const gaji = makeRule({
  id: 'r-gaji',
  name: 'Gaji',
  type: 'income',
  accountId: 'acc-2',
  categoryId: null,
  amount: 8_000_000,
  dayOfMonth: 1,
  nextRunOn: null,
  pausedAt: '2026-12-10T03:00:00.000Z',
})

type Reply = AxiosResponse | AxiosError
type Handler = (config: InternalAxiosRequestConfig) => Reply | Promise<Reply>

function listOf(config: InternalAxiosRequestConfig, data: unknown[]) {
  return ok(config, {
    data,
    meta: { page: 1, totalPage: 1, totalData: data.length },
  })
}

function startServer(
  rules: RecurringRuleDto[],
  extra: Record<string, Handler> = {},
) {
  const state = { rules }

  serve({
    'GET /recurring': (config) => list(config, state.rules),
    'GET /accounts': (config) => listOf(config, ACCOUNTS),
    'GET /categories': (config) => listOf(config, CATEGORIES),
    ...extra,
  })

  return state
}

function writes(method: string) {
  return requests.filter((request) => request.method === method)
}

function lastBody(method: string) {
  return JSON.parse(writes(method).at(-1)?.data as string) as unknown
}

function setOnline(online: boolean) {
  jest.spyOn(navigator, 'onLine', 'get').mockReturnValue(online)
  act(() => {
    window.dispatchEvent(new Event(online ? 'online' : 'offline'))
  })
}

async function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  })

  await act(async () => {
    render(
      <AuthProvider>
        <QueryClientProvider client={client}>
          <RecurringPage />
        </QueryClientProvider>
      </AuthProvider>,
    )
  })
}

function setupUser() {
  return userEvent.setup({ advanceTimers: jest.advanceTimersByTime })
}

function card(name: string) {
  return within(screen.getByRole('article', { name }))
}

async function openAdd(user: UserEvent) {
  await user.click(screen.getAllByRole('button', { name: /Tambah/ })[0])

  const sheet = within(await screen.findByRole('dialog'))

  // Akun dan kategori dimuat di dalam sheet.
  await sheet.findByLabelText('Nama')

  return sheet
}

beforeEach(() => {
  jest.useFakeTimers({ now: NOW, doNotFake: [...everythingButDate] })
  authStore.setState({ user: makeUser(), status: 'authenticated' })
})

afterEach(async () => {
  jest.restoreAllMocks()
  jest.useRealTimers()
  authStore.setState(defaultInitState)
  await closeDb()
  await deleteDB(DB_NAME)
})

describe('RecurringPage: daftar', () => {
  it('aktif urut jatuh tempo terdekat, dijeda terpisah dengan badge', async () => {
    startServer([gaji, listrik, sewa, kopi, parkir])
    await renderPage()

    const [activeSection, pausedSection] = await screen.findAllByRole('list')

    expect(
      screen.getByRole('heading', { name: 'Aktif (4)' }),
    ).toBeInTheDocument()
    expect(
      within(activeSection)
        .getAllByRole('heading')
        .map((heading) => heading.textContent),
    ).toEqual(['Parkir', 'Tagihan listrik', 'Langganan kopi', 'Sewa kos'])
    expect(
      screen.getByRole('heading', { name: 'Dijeda (1)' }),
    ).toBeInTheDocument()

    const paused = within(pausedSection)

    expect(paused.getByText('Gaji')).toBeInTheDocument()
    expect(paused.getByText('Dijeda')).toBeInTheDocument()
    expect(paused.queryByText('Berikutnya')).not.toBeInTheDocument()
    expect(await paused.findByText('Pemasukan · BCA')).toBeInTheDocument()
    expect(within(activeSection).queryByText('Dijeda')).not.toBeInTheDocument()
  })

  it('kartu menampilkan jenis, nominal, deskripsi jadwal, dan tanggal berikutnya', async () => {
    startServer([listrik, sewa, kopi, parkir, gaji])
    await renderPage()
    await screen.findByText('Tagihan listrik')

    const bill = card('Tagihan listrik')

    expect(
      await bill.findByText('Pengeluaran · Dompet · Listrik'),
    ).toBeInTheDocument()
    expect(bill.getByText(/Rp\s350\.000/)).toBeInTheDocument()
    expect(bill.getByText('Setiap bulan tanggal 25')).toBeInTheDocument()
    expect(bill.getByText('Jumat, 25 Des')).toBeInTheDocument()

    expect(
      card('Sewa kos').getByText(
        'Setiap bulan tanggal 31 (bulan pendek: hari terakhir)',
      ),
    ).toBeInTheDocument()
    expect(card('Langganan kopi').getByText('Setiap Senin')).toBeInTheDocument()
    expect(
      card('Langganan kopi').getByText('Senin, 28 Des'),
    ).toBeInTheDocument()
    expect(card('Parkir').getByText('Setiap hari')).toBeInTheDocument()
    expect(card('Parkir').getByText('Besok')).toBeInTheDocument()
  })

  it('lastError tampil sebagai pesan katalog, bukan kode mentah', async () => {
    startServer([listrik, sewa])
    await renderPage()
    await screen.findByText('Sewa kos')

    const rent = card('Sewa kos')

    expect(
      rent.getByText('Transaksi terakhir gagal dibuat.'),
    ).toBeInTheDocument()
    expect(
      rent.getByText(errorMessages.categoryNotFound, { exact: false }),
    ).toBeInTheDocument()
    expect(rent.queryByText(/categoryNotFound/)).not.toBeInTheDocument()
    expect(
      card('Tagihan listrik').queryByText(/gagal dibuat/),
    ).not.toBeInTheDocument()
  })

  it('belum ada aturan: ajakan menambah', async () => {
    startServer([])
    await renderPage()

    expect(
      await screen.findByText('Belum ada transaksi berulang'),
    ).toBeInTheDocument()
  })

  it('gagal memuat: pesan galat dan coba lagi memuat ulang', async () => {
    const user = setupUser()
    let fail = true

    startServer([], {
      'GET /recurring': (config) =>
        fail ? httpError(config, 500) : list(config, [listrik]),
    })
    await renderPage()

    expect(
      await screen.findByText('Transaksi berulang belum bisa dimuat'),
    ).toBeInTheDocument()

    fail = false
    await user.click(screen.getByRole('button', { name: 'Coba lagi' }))

    expect(await screen.findByText('Tagihan listrik')).toBeInTheDocument()
  })
})

describe('RecurringPage: batas 50 aturan', () => {
  it('tombol tambah nonaktif dan alasannya dijelaskan', async () => {
    const rules = Array.from({ length: 50 }, (_, index) =>
      makeRule({ id: `r-${index}`, name: `Aturan ${index}` }),
    )

    startServer(rules)
    await renderPage()
    await screen.findByText('Aturan 0')

    const add = screen.getByRole('button', { name: /Tambah/ })

    expect(add).toBeDisabled()
    expect(add).toHaveAccessibleDescription(/Sudah ada 50 transaksi berulang/)
  })

  it('409 recurringLimitReached dari server tampil di atas form', async () => {
    const user = setupUser()

    startServer([listrik], {
      'POST /recurring': (config) =>
        fieldError(config, 409, [
          { code: 'recurringLimitReached', attr: null },
        ]),
    })
    await renderPage()
    await screen.findByText('Tagihan listrik')

    const sheet = await openAdd(user)

    await user.type(sheet.getByLabelText('Nama'), 'Internet')
    await user.type(sheet.getByLabelText('Nominal'), '300000')
    await user.click(sheet.getByRole('radio', { name: 'Listrik' }))
    await user.click(sheet.getByRole('button', { name: 'Simpan' }))

    expect(
      await sheet.findByText(errorMessages.recurringLimitReached),
    ).toHaveAttribute('role', 'alert')
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })
})

describe('RecurringPage: offline baca-saja', () => {
  it('daftar dari cache tampil dengan banner, semua aksi menulis nonaktif', async () => {
    await kvSet(RECURRING_LIST_KEY, [listrik, gaji])
    startServer([], {
      'GET /recurring': (config) => networkError(config),
      'GET /categories': (config) => networkError(config),
    })
    setOnline(false)
    await renderPage()

    expect(await screen.findByText('Tagihan listrik')).toBeInTheDocument()
    expect(screen.getByText(/Kamu sedang offline/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Tambah/ })).toBeDisabled()

    for (const name of [
      'Jeda Tagihan listrik',
      'Ubah Tagihan listrik',
      'Hapus Tagihan listrik',
      'Lanjutkan Gaji',
      'Hapus Gaji',
    ]) {
      expect(screen.getByRole('button', { name })).toBeDisabled()
    }
    expect(writes('get').filter(({ url }) => url === '/recurring')).toEqual([])
  })
})

describe('RecurringPage: tambah', () => {
  it('mingguan: body berisi dayOfWeek, dayOfMonth null, mulai hari ini', async () => {
    const user = setupUser()
    const created = makeRule({
      id: 'r-baru',
      name: 'Kopi',
      frequency: 'weekly',
      dayOfWeek: 5,
      dayOfMonth: null,
      nextRunOn: '2026-12-25',
    })
    const state = startServer([], {
      'POST /recurring': (config) => {
        state.rules = [created]

        return item(config, created)
      },
    })

    await renderPage()
    await screen.findByText('Belum ada transaksi berulang')

    const sheet = await openAdd(user)

    await user.type(sheet.getByLabelText('Nama'), '  Kopi ')
    await user.type(sheet.getByLabelText('Nominal'), '25000')
    await user.click(sheet.getByRole('radio', { name: 'Makan' }))
    await user.click(sheet.getByRole('radio', { name: 'Mingguan' }))

    // Hari awal mengikuti tanggal mulai (Selasa), lalu diganti.
    expect(sheet.getByRole('radio', { name: 'Selasa' })).toBeChecked()
    await user.click(sheet.getByRole('radio', { name: 'Jumat' }))
    expect(sheet.getByLabelText('Tanggal mulai')).toHaveValue('2026-12-22')
    await user.click(sheet.getByRole('button', { name: 'Simpan' }))

    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    )
    expect(lastBody('post')).toEqual({
      name: 'Kopi',
      type: 'expense',
      accountId: 'acc-1',
      categoryId: 'cat-makan',
      amount: 25_000,
      note: null,
      frequency: 'weekly',
      dayOfWeek: 5,
      dayOfMonth: null,
      startOn: '2026-12-22',
    })
    expect(await screen.findByText('Setiap Jumat')).toBeInTheDocument()
  })

  it('bulanan pemasukan: tanpa kategori, tanggal 31, tanggal mulai dan catatan', async () => {
    const user = setupUser()

    startServer([], {
      'POST /recurring': (config) => item(config, gaji),
    })
    await renderPage()
    await screen.findByText('Belum ada transaksi berulang')

    const sheet = await openAdd(user)

    await user.click(sheet.getByRole('radio', { name: 'Pemasukan' }))
    expect(
      sheet.queryByRole('radiogroup', { name: 'Kategori' }),
    ).not.toBeInTheDocument()
    // Akun diarsipkan tidak bisa dipilih untuk aturan baru.
    expect(
      sheet.queryByRole('radio', { name: 'Rekening lama' }),
    ).not.toBeInTheDocument()

    await user.type(sheet.getByLabelText('Nama'), 'Gaji')
    await user.type(sheet.getByLabelText('Nominal'), '8000000')
    await user.click(sheet.getByRole('radio', { name: 'BCA' }))
    expect(sheet.getByLabelText('Tanggal')).toHaveAccessibleDescription(
      /bulan yang lebih pendek memakai hari terakhir/,
    )
    await user.selectOptions(sheet.getByLabelText('Tanggal'), '31')
    fireEvent.change(sheet.getByLabelText('Tanggal mulai'), {
      target: { value: '2027-01-01' },
    })
    await user.type(sheet.getByLabelText('Catatan (opsional)'), 'Kantor')
    await user.click(sheet.getByRole('button', { name: 'Simpan' }))

    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    )
    expect(lastBody('post')).toEqual({
      name: 'Gaji',
      type: 'income',
      accountId: 'acc-2',
      categoryId: null,
      amount: 8_000_000,
      note: 'Kantor',
      frequency: 'monthly',
      dayOfWeek: null,
      dayOfMonth: 31,
      startOn: '2027-01-01',
    })
  })

  it('tanggal mulai sebelum hari ini ditolak di klien tanpa POST', async () => {
    const user = setupUser()

    startServer([])
    await renderPage()
    await screen.findByText('Belum ada transaksi berulang')

    const sheet = await openAdd(user)

    await user.click(sheet.getByRole('button', { name: 'Simpan' }))

    expect(sheet.getByLabelText('Nama')).toHaveAccessibleDescription(
      'Isi nama transaksi berulang.',
    )
    expect(
      sheet.getByRole('radiogroup', { name: 'Kategori' }),
    ).toHaveAccessibleDescription('Pilih kategorinya.')

    fireEvent.change(sheet.getByLabelText('Tanggal mulai'), {
      target: { value: '2026-12-21' },
    })
    await user.click(sheet.getByRole('button', { name: 'Simpan' }))

    expect(sheet.getByLabelText('Tanggal mulai')).toHaveAccessibleDescription(
      /Tanggal mulai tidak boleh sebelum hari ini/,
    )
    expect(writes('post')).toHaveLength(0)
  })

  it('400 startOnInPast dari server tampil di field tanggal mulai', async () => {
    const user = setupUser()

    // Hari berganti di server sebelum form dikirim.
    startServer([], {
      'POST /recurring': (config) =>
        fieldError(config, 400, [{ code: 'startOnInPast', attr: 'startOn' }]),
    })
    await renderPage()
    await screen.findByText('Belum ada transaksi berulang')

    const sheet = await openAdd(user)

    await user.type(sheet.getByLabelText('Nama'), 'Internet')
    await user.type(sheet.getByLabelText('Nominal'), '300000')
    await user.click(sheet.getByRole('radio', { name: 'Listrik' }))
    await user.click(sheet.getByRole('button', { name: 'Simpan' }))

    await waitFor(() =>
      expect(sheet.getByLabelText('Tanggal mulai')).toHaveAccessibleDescription(
        new RegExp(errorMessages.startOnInPast),
      ),
    )
    expect(sheet.getByLabelText('Tanggal mulai')).toHaveAttribute(
      'aria-invalid',
      'true',
    )
    expect(sheet.getByLabelText('Nama')).not.toHaveAttribute('aria-invalid')
  })

  it('400 scheduleFieldInvalid dari server tampil di pilihan hari', async () => {
    const user = setupUser()

    startServer([], {
      'POST /recurring': (config) =>
        fieldError(config, 400, [
          { code: 'scheduleFieldInvalid', attr: 'dayOfWeek' },
        ]),
    })
    await renderPage()
    await screen.findByText('Belum ada transaksi berulang')

    const sheet = await openAdd(user)

    await user.type(sheet.getByLabelText('Nama'), 'Kopi')
    await user.type(sheet.getByLabelText('Nominal'), '25000')
    await user.click(sheet.getByRole('radio', { name: 'Makan' }))
    await user.click(sheet.getByRole('radio', { name: 'Mingguan' }))
    await user.click(sheet.getByRole('button', { name: 'Simpan' }))

    const days = sheet.getByRole('radiogroup', { name: 'Hari' })

    await waitFor(() =>
      expect(days).toHaveAccessibleDescription(
        errorMessages.scheduleFieldInvalid,
      ),
    )
    expect(days).toHaveAttribute('aria-invalid', 'true')
  })

  it('kirim ganda saat menyimpan hanya mengirim satu POST', async () => {
    const user = setupUser()
    const reply = deferred<void>()

    startServer([], {
      'POST /recurring': async (config) => {
        await reply.promise

        return item(config, kopi)
      },
    })
    await renderPage()
    await screen.findByText('Belum ada transaksi berulang')

    const sheet = await openAdd(user)

    await user.type(sheet.getByLabelText('Nama'), 'Kopi')
    await user.type(sheet.getByLabelText('Nominal'), '25000')
    await user.click(sheet.getByRole('radio', { name: 'Makan' }))

    const form = sheet
      .getByRole('button', { name: 'Simpan' })
      .closest('form') as HTMLFormElement

    await act(async () => {
      fireEvent.submit(form)
      fireEvent.submit(form)
    })

    expect(writes('post')).toHaveLength(1)
    expect(sheet.getByRole('button', { name: 'Menyimpan…' })).toBeDisabled()

    await act(async () => {
      reply.resolve()
    })
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    )
    expect(writes('post')).toHaveLength(1)
  })
})

describe('RecurringPage: ubah', () => {
  it('jenis terkunci, catatan ke depan tampil, hanya field berubah yang dikirim', async () => {
    const user = setupUser()

    startServer([listrik], {
      'PATCH /recurring/r-listrik': (config) =>
        item(config, { ...listrik, amount: 400_000 }),
    })
    await renderPage()
    await user.click(
      await screen.findByRole('button', { name: 'Ubah Tagihan listrik' }),
    )

    const sheet = within(await screen.findByRole('dialog'))
    const amount = await sheet.findByLabelText('Nominal')

    expect(sheet.getByRole('radio', { name: 'Pengeluaran' })).toBeDisabled()
    expect(sheet.getByRole('radio', { name: 'Pemasukan' })).toBeDisabled()
    expect(
      sheet.getByText('Perubahan hanya berlaku untuk kemunculan berikutnya.'),
    ).toBeInTheDocument()
    // Jadwal tidak diubah: tanggal mulai tidak tampil.
    expect(sheet.queryByLabelText('Tanggal mulai')).not.toBeInTheDocument()

    await user.clear(amount)
    await user.type(amount, '400000')
    await user.click(sheet.getByRole('button', { name: 'Simpan' }))

    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    )
    expect(lastBody('patch')).toEqual({ amount: 400_000 })
  })

  it('simpan tanpa perubahan menutup sheet tanpa PATCH', async () => {
    const user = setupUser()

    startServer([listrik])
    await renderPage()
    await user.click(
      await screen.findByRole('button', { name: 'Ubah Tagihan listrik' }),
    )

    const sheet = within(await screen.findByRole('dialog'))

    await sheet.findByLabelText('Nominal')
    await user.click(sheet.getByRole('button', { name: 'Simpan' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(writes('patch')).toHaveLength(0)
  })

  it('mengubah jadwal memunculkan tanggal mulai dan mengirimnya bersama jadwal', async () => {
    const user = setupUser()

    startServer([listrik], {
      'PATCH /recurring/r-listrik': (config) =>
        item(config, { ...listrik, dayOfMonth: 10 }),
    })
    await renderPage()
    await user.click(
      await screen.findByRole('button', { name: 'Ubah Tagihan listrik' }),
    )

    const sheet = within(await screen.findByRole('dialog'))

    await user.selectOptions(await sheet.findByLabelText('Tanggal'), '10')

    // Tanggal mulai lama (1 Nov) sudah lewat: diganti hari ini.
    expect(sheet.getByLabelText('Tanggal mulai')).toHaveValue('2026-12-22')
    await user.click(sheet.getByRole('button', { name: 'Simpan' }))

    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    )
    expect(lastBody('patch')).toEqual({
      dayOfMonth: 10,
      startOn: '2026-12-22',
    })
  })
})

describe('RecurringPage: jeda, lanjutkan, hapus', () => {
  it('jeda mengirim paused: true dan aturan pindah ke Dijeda', async () => {
    const user = setupUser()
    const pausedListrik = {
      ...listrik,
      nextRunOn: null,
      pausedAt: '2026-12-22T03:00:00.000Z',
    }
    const state = startServer([listrik], {
      'PATCH /recurring/r-listrik': (config) => {
        state.rules = [pausedListrik]

        return item(config, pausedListrik)
      },
    })

    await renderPage()
    await user.click(
      await screen.findByRole('button', { name: 'Jeda Tagihan listrik' }),
    )

    expect(
      await screen.findByRole('button', { name: 'Lanjutkan Tagihan listrik' }),
    ).toBeInTheDocument()
    expect(lastBody('patch')).toEqual({ paused: true })
    expect(
      screen.getByRole('heading', { name: 'Dijeda (1)' }),
    ).toBeInTheDocument()
    expect(card('Tagihan listrik').getByText('Dijeda')).toBeInTheDocument()
  })

  it('lanjutkan mengirim paused: false', async () => {
    const user = setupUser()
    const resumed = { ...gaji, pausedAt: null, nextRunOn: '2027-01-01' }
    const state = startServer([gaji], {
      'PATCH /recurring/r-gaji': (config) => {
        state.rules = [resumed]

        return item(config, resumed)
      },
    })

    await renderPage()
    await user.click(
      await screen.findByRole('button', { name: 'Lanjutkan Gaji' }),
    )

    expect(
      await screen.findByRole('button', { name: 'Jeda Gaji' }),
    ).toBeInTheDocument()
    expect(lastBody('patch')).toEqual({ paused: false })
    expect(card('Gaji').getByText('Jumat, 1 Jan 2027')).toBeInTheDocument()
  })

  it('jeda yang gagal menampilkan pesan dan aturan tetap aktif', async () => {
    const user = setupUser()

    startServer([listrik], {
      'PATCH /recurring/r-listrik': (config) =>
        httpError(config, 404, ['notFound']),
    })
    await renderPage()
    await user.click(
      await screen.findByRole('button', { name: 'Jeda Tagihan listrik' }),
    )

    expect(await screen.findByRole('alert')).toHaveTextContent(
      errorMessages.notFound,
    )
    expect(
      screen.getByRole('button', { name: 'Jeda Tagihan listrik' }),
    ).toBeEnabled()
    expect(screen.queryByText('Dijeda')).not.toBeInTheDocument()
  })

  it('hapus meminta konfirmasi bahwa transaksi lama tetap ada, lalu DELETE', async () => {
    const user = setupUser()
    const state = startServer([listrik, kopi], {
      'DELETE /recurring/r-listrik': (config) => {
        state.rules = [kopi]

        return ok(config, '', 204)
      },
    })

    await renderPage()
    await user.click(
      await screen.findByRole('button', { name: 'Hapus Tagihan listrik' }),
    )

    const confirm = within(await screen.findByRole('alertdialog'))

    expect(
      confirm.getByText(/Transaksi yang sudah dibuat tetap ada/),
    ).toBeInTheDocument()
    expect(writes('delete')).toHaveLength(0)

    await user.click(confirm.getByRole('button', { name: 'Hapus' }))

    await waitFor(() =>
      expect(screen.queryByText('Tagihan listrik')).not.toBeInTheDocument(),
    )
    expect(writes('delete').map(({ url }) => url)).toEqual([
      '/recurring/r-listrik',
    ])
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  })
})
