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
import { deleteDB } from 'idb'

import { AuthProvider } from '#/lib/auth/context'
import { authStore, defaultInitState } from '#/lib/auth/store'
import { closeDb } from '#/lib/db/database'
import { DB_NAME } from '#/lib/db/schema'
import { replaceAll } from '#/lib/db/stores'
import { GoalsPage } from '#/routes/(authenticated)/goals/-components/goals-page'
import type { GoalDto } from '#/types/api/goal'

import { makeUser } from '../../lib/auth/fixtures'
import { makeBudget } from '../../lib/budgets/fixtures'
import {
  goalUnrealisticError,
  httpError,
  item,
  list,
  makeGoal,
  networkError,
  requests,
  serve,
} from '../../lib/goals/fixtures'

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

const rp = (value: string) => `Rp ${value}`

const dana = makeGoal({
  id: 'g-dana',
  name: 'Dana darurat',
  savedAmount: 1_050_000,
  progressPercent: 35,
  estimatedDate: null,
})
const motor = makeGoal({
  id: 'g-motor',
  name: 'Motor baru',
  isPrimary: false,
  targetAmount: 20_000_000,
  savedAmount: 5_000_000,
  progressPercent: 25,
  monthlyNeed: 2_500_000,
  estimatedDate: '2027-06-30',
  deadline: '2027-08-31',
})
const jajan = makeGoal({
  id: 'g-jajan',
  type: 'spending_cap',
  name: 'Batas jajan',
  isPrimary: false,
  targetAmount: 1_000_000,
  savedAmount: 0,
  deadline: null,
  monthlyNeed: null,
  progressPercent: 120,
})
const lama = makeGoal({
  id: 'g-lama',
  name: 'Gadget lama',
  isPrimary: false,
  archivedAt: '2026-12-01T03:00:00.000Z',
})

type Server = { goals: GoalDto[] }

function lastWrite(method: string) {
  return requests.filter((request) => request.method === method).at(-1)
}

function startServer(
  goals: GoalDto[],
  extra: Parameters<typeof serve>[0] = {},
) {
  const state: Server = { goals }

  serve({
    'GET /goals': (config) => list(config, state.goals),
    'GET /budgets/current': (config) => item(config, makeBudget()),
    ...extra,
  })

  return state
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
          <GoalsPage />
        </QueryClientProvider>
      </AuthProvider>,
    )
  })
}

beforeEach(() => {
  jest.useFakeTimers({
    now: new Date('2026-12-21T03:00:00Z'),
    doNotFake: [...everythingButDate],
  })
  authStore.setState({ user: makeUser(), status: 'authenticated' })
})

afterEach(async () => {
  jest.restoreAllMocks()
  jest.useRealTimers()
  authStore.setState(defaultInitState)
  await closeDb()
  await deleteDB(DB_NAME)
})

describe('GoalsPage: daftar', () => {
  it('kartu menampilkan progres, kebutuhan per bulan, perkiraan tanggal, dan tanda Utama', async () => {
    startServer([motor, dana, jajan])
    await renderPage()

    const cards = await screen.findAllByRole('article')

    // Utama di depan, lalu urutan server.
    expect(
      cards.map((card) => within(card).getByRole('heading').textContent),
    ).toEqual(['Dana darurat', 'Motor baru', 'Batas jajan'])

    const primary = within(cards[0])

    expect(primary.getByText('Utama')).toBeInTheDocument()
    expect(primary.getByText('35%')).toBeInTheDocument()
    expect(
      primary.getByText(`${rp('1.050.000')} dari ${rp('3.000.000')}`),
    ).toBeInTheDocument()
    expect(primary.getByRole('progressbar')).toHaveAttribute(
      'aria-valuenow',
      '35',
    )
    expect(primary.getByText(`${rp('1.000.000')} / bulan`)).toBeInTheDocument()
    expect(primary.getByText('Belum cukup data')).toBeInTheDocument()
    expect(primary.getByText(/tenggat 28 Feb 2027/)).toBeInTheDocument()

    const other = within(cards[1])

    expect(other.queryByText('Utama')).not.toBeInTheDocument()
    expect(other.getByText('30 Jun 2027')).toBeInTheDocument()
    expect(screen.getByText('3 dari 3')).toBeInTheDocument()
  })

  it('batas belanja melewati 100% ditandai dan bilah tidak melebihi penuh', async () => {
    startServer([dana, jajan])
    await renderPage()

    const card = within((await screen.findAllByRole('article'))[1])

    expect(card.getByText('120%')).toBeInTheDocument()
    expect(card.getByText('Melewati batas')).toBeInTheDocument()
    expect(card.getByRole('progressbar')).toHaveAttribute(
      'aria-valuenow',
      '100',
    )
    expect(card.queryByText('Perkiraan tercapai')).not.toBeInTheDocument()
    expect(
      card.queryByRole('button', { name: /Catat setoran/ }),
    ).not.toBeInTheDocument()
  })

  it('target diarsipkan tersembunyi sampai saklar dinyalakan', async () => {
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime })

    startServer([dana, lama])
    await renderPage()

    await screen.findByText('Dana darurat')
    expect(screen.queryByText('Gadget lama')).not.toBeInTheDocument()

    await user.click(
      screen.getByRole('switch', { name: 'Tampilkan diarsipkan (1)' }),
    )

    expect(screen.getByText('Gadget lama')).toBeInTheDocument()
    expect(
      screen.getByText('Diarsipkan', { selector: 'span' }),
    ).toBeInTheDocument()
  })

  it('belum ada target: ajakan menambah', async () => {
    startServer([])
    await renderPage()

    expect(await screen.findByText('Belum ada target')).toBeInTheDocument()
  })
})

describe('GoalsPage: batas 3 target aktif (F03-3)', () => {
  it('tombol tambah nonaktif dan buka arsip tertutup saat sudah 3 aktif', async () => {
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime })

    startServer([dana, motor, jajan, lama])
    await renderPage()

    await screen.findByText('Dana darurat')

    expect(screen.getByRole('button', { name: /Tambah target/ })).toBeDisabled()
    expect(screen.getByText(/Maksimal 3 target aktif/)).toBeInTheDocument()

    await user.click(
      screen.getByRole('switch', { name: /Tampilkan diarsipkan/ }),
    )

    expect(screen.getByRole('button', { name: 'Buka arsip' })).toBeDisabled()
  })

  it('tombol tambah aktif bila aktif kurang dari 3', async () => {
    startServer([dana, motor])
    await renderPage()

    await screen.findByText('Dana darurat')

    expect(screen.getByRole('button', { name: /Tambah target/ })).toBeEnabled()
  })
})

describe('GoalsPage: offline baca-saja', () => {
  it('daftar dari cache tampil, semua aksi mutasi nonaktif', async () => {
    await replaceAll('goals', [dana, motor, lama])
    startServer([], {
      'GET /goals': (config) => networkError(config),
      'GET /budgets/current': (config) => networkError(config),
    })
    setOnline(false)
    await renderPage()

    expect(await screen.findByText('Dana darurat')).toBeInTheDocument()
    expect(screen.getByText(/Kamu sedang offline/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Tambah target/ })).toBeDisabled()
    expect(
      screen.getByRole('button', { name: 'Catat setoran Dana darurat' }),
    ).toBeDisabled()
    expect(
      screen.getByRole('button', { name: 'Ubah Dana darurat' }),
    ).toBeDisabled()
    expect(
      screen.getByRole('button', { name: 'Jadikan Motor baru utama' }),
    ).toBeDisabled()
  })

  it('tidak ada data tersimpan: dijelaskan, bukan daftar kosong biasa', async () => {
    startServer([], { 'GET /goals': (config) => networkError(config) })
    setOnline(false)
    await renderPage()

    // Tanpa cache, galat jaringan diteruskan sebagai kegagalan muat.
    expect(
      await screen.findByText('Target belum bisa dimuat'),
    ).toBeInTheDocument()
  })
})

describe('GoalsPage: tambah target', () => {
  async function fillSavings(
    user: ReturnType<typeof userEvent.setup>,
    target: string,
    deadline: string,
  ) {
    await user.click(
      screen.getAllByRole('button', { name: /Tambah target/ })[0],
    )

    const sheet = within(await screen.findByRole('dialog'))

    await user.type(sheet.getByLabelText('Nama target'), 'Dana liburan')
    await user.type(sheet.getByLabelText('Jumlah target'), target)
    fireEvent.change(sheet.getByLabelText('Tenggat'), {
      target: { value: deadline },
    })

    return sheet
  }

  it('BR-5: target tak realistis ditolak di klien dengan jumlah maksimum, tanpa POST', async () => {
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime })

    startServer([])
    await renderPage()
    await screen.findByText('Belum ada target')

    // P 8 jt, T 3 jt → maksimum 5 jt per bulan; 12 jt dalam 1 bulan = 12 jt.
    const sheet = await fillSavings(user, '12000000', '2026-12-31')

    expect(
      await sheet.findByText(/Maksimal Rp 5\.000\.000 per bulan/),
    ).toBeInTheDocument()

    await user.click(sheet.getByRole('button', { name: 'Simpan' }))

    expect(
      sheet.getByText('Perkecil target atau perpanjang tenggat.'),
    ).toBeInTheDocument()
    expect(lastWrite('post')).toBeUndefined()
  })

  it('target wajar disimpan dengan nominal dan tenggat dari form', async () => {
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime })
    const created = makeGoal({ id: 'g-baru', name: 'Dana liburan' })
    const state = startServer([], {
      'POST /goals': (config) => {
        state.goals = [created]

        return item(config, created)
      },
    })

    await renderPage()
    await screen.findByText('Belum ada target')

    const sheet = await fillSavings(user, '3000000', '2027-02-28')

    await user.click(sheet.getByRole('button', { name: 'Simpan' }))

    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    )
    expect(JSON.parse(lastWrite('post')?.data as string)).toEqual({
      type: 'savings',
      name: 'Dana liburan',
      targetAmount: 3_000_000,
      savedAmount: 0,
      deadline: '2027-02-28',
    })
    expect(await screen.findByRole('article')).toBeInTheDocument()
  })

  it('409 goalLimitReached dari server ditampilkan di form dan sheet tetap terbuka', async () => {
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime })

    startServer([dana], {
      'POST /goals': (config) => httpError(config, 409, ['goalLimitReached']),
    })
    await renderPage()
    await screen.findByText('Dana darurat')

    const sheet = await fillSavings(user, '3000000', '2027-02-28')

    await user.click(sheet.getByRole('button', { name: 'Simpan' }))

    expect(
      await sheet.findByText(
        'Target aktif sudah 3. Arsipkan atau hapus satu target dulu.',
      ),
    ).toBeInTheDocument()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('400 goalUnrealistic dari server: jumlah maksimum dari meta tampil di field target', async () => {
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime })

    // Klien (P 8 jt, T 3 jt) meloloskan 3 jt; server punya P − T terbaru 800 rb.
    startServer([], {
      'POST /goals': (config) => goalUnrealisticError(config, 800_000),
    })
    await renderPage()
    await screen.findByText('Belum ada target')

    const sheet = await fillSavings(user, '3000000', '2027-02-28')

    await user.click(sheet.getByRole('button', { name: 'Simpan' }))

    expect(
      await sheet.findByText(/Maksimal Rp\s800\.000 per bulan\./),
    ).toBeInTheDocument()
    expect(sheet.queryByText(/9999999/)).not.toBeInTheDocument()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })
})

describe('GoalsPage: aksi target', () => {
  it('Jadikan utama mengirim isPrimary dan daftar mengikuti server', async () => {
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime })
    const state = startServer([dana, motor], {
      'PATCH /goals/g-motor': (config) => {
        state.goals = [
          { ...dana, isPrimary: false },
          { ...motor, isPrimary: true },
        ]

        return item(config, state.goals[1])
      },
    })

    await renderPage()
    await user.click(
      await screen.findByRole('button', { name: 'Jadikan Motor baru utama' }),
    )

    await waitFor(() =>
      expect(
        within(screen.getAllByRole('article')[0]).getByText('Motor baru'),
      ).toBeInTheDocument(),
    )
    expect(JSON.parse(lastWrite('patch')?.data as string)).toEqual({
      isPrimary: true,
    })
    expect(screen.getAllByText('Utama')).toHaveLength(1)
  })

  it('Catat setoran menambah ke jumlah terkumpul', async () => {
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime })

    startServer([dana], {
      'PATCH /goals/g-dana': (config) =>
        item(config, { ...dana, savedAmount: 1_550_000 }),
    })
    await renderPage()
    await user.click(
      await screen.findByRole('button', { name: 'Catat setoran Dana darurat' }),
    )

    const sheet = within(await screen.findByRole('dialog'))

    await user.click(sheet.getByRole('button', { name: 'Simpan setoran' }))
    expect(
      sheet.getByText('Isi jumlah setoran, minimal Rp 1.'),
    ).toBeInTheDocument()
    expect(lastWrite('patch')).toBeUndefined()

    await user.type(sheet.getByLabelText('Jumlah setoran'), '500000')
    expect(sheet.getByText(/Terkumpul jadi Rp 1\.550\.000/)).toBeInTheDocument()
    await user.click(sheet.getByRole('button', { name: 'Simpan setoran' }))

    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    )
    expect(JSON.parse(lastWrite('patch')?.data as string)).toEqual({
      savedAmount: 1_550_000,
    })
  })

  it('mengubah nama target yang tenggatnya sudah lewat tetap bisa disimpan', async () => {
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime })
    const expired = makeGoal({ deadline: '2026-11-30' })

    startServer([expired], {
      'PATCH /goals/goal-1': (config) =>
        item(config, { ...expired, name: 'Dana aman' }),
    })
    await renderPage()
    await user.click(
      await screen.findByRole('button', { name: 'Ubah Dana darurat' }),
    )

    const sheet = within(await screen.findByRole('dialog'))
    const name = sheet.getByLabelText('Nama target')

    await user.clear(name)
    await user.type(name, 'Dana aman')
    await user.click(sheet.getByRole('button', { name: 'Simpan' }))

    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    )
    expect(JSON.parse(lastWrite('patch')?.data as string)).toEqual({
      name: 'Dana aman',
    })
  })

  it('arsip meminta konfirmasi lalu mengirim archived: true', async () => {
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime })
    const state = startServer([dana, motor], {
      'PATCH /goals/g-motor': (config) => {
        const archived = { ...motor, archivedAt: '2026-12-21T03:00:00.000Z' }

        state.goals = [dana, archived]

        return item(config, archived)
      },
    })

    await renderPage()
    await user.click(
      await screen.findByRole('button', { name: 'Ubah Motor baru' }),
    )
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', {
        name: 'Arsipkan target',
      }),
    )

    const confirm = within(await screen.findByRole('alertdialog'))

    expect(lastWrite('patch')).toBeUndefined()
    await user.click(confirm.getByRole('button', { name: 'Arsipkan' }))

    await waitFor(() =>
      expect(screen.queryByText('Motor baru')).not.toBeInTheDocument(),
    )
    expect(JSON.parse(lastWrite('patch')?.data as string)).toEqual({
      archived: true,
    })
  })

  it('hapus meminta konfirmasi lalu memanggil DELETE dan menghilangkan kartu', async () => {
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime })
    const state = startServer([dana, motor], {
      'DELETE /goals/g-motor': (config) => {
        state.goals = [dana]

        return item(config, null)
      },
    })

    await renderPage()
    await user.click(
      await screen.findByRole('button', { name: 'Ubah Motor baru' }),
    )
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', {
        name: 'Hapus target',
      }),
    )
    await user.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Hapus',
      }),
    )

    await waitFor(() =>
      expect(screen.queryByText('Motor baru')).not.toBeInTheDocument(),
    )
    expect(lastWrite('delete')?.url).toBe('/goals/g-motor')
  })

  it('membuka arsip yang ditolak server menampilkan pesan, daftar tidak berubah', async () => {
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime })

    startServer([dana, lama], {
      'PATCH /goals/g-lama': (config) =>
        httpError(config, 409, ['goalLimitReached']),
    })
    await renderPage()
    await screen.findByText('Dana darurat')
    await user.click(
      screen.getByRole('switch', { name: /Tampilkan diarsipkan/ }),
    )
    await user.click(screen.getByRole('button', { name: 'Buka arsip' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Target aktif sudah 3',
    )
    expect(screen.getAllByRole('article')).toHaveLength(2)
  })
})
