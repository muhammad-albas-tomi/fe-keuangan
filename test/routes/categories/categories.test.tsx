import '../../lib/db/structured-clone'
import 'fake-indexeddb/auto'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { deleteDB } from 'idb'
import type { ComponentType } from 'react'

import { closeDb } from '#/lib/db/database'
import { DB_NAME } from '#/lib/db/schema'
import { put } from '#/lib/db/stores'
import { Route } from '#/routes/(authenticated)/categories/index'
import type { CategoryDto } from '#/types/api/category'

import {
  httpError,
  item,
  list,
  makeCategory,
  networkError,
  requests,
  serve,
} from '../../lib/categories/fixtures'

const Page = Route.options.component as ComponentType

const makan = makeCategory({
  id: 'makan',
  name: 'Makan',
  monthlyLimit: 1_500_000,
})
const transport = makeCategory({ id: 'transport', name: 'Transport' })
const sewa = makeCategory({ id: 'sewa', name: 'Sewa', kind: 'fixed' })
const lama = makeCategory({
  id: 'lama',
  name: 'Arisan',
  kind: 'fixed',
  archivedAt: '2026-12-01T00:00:00.000Z',
})

function renderPage() {
  const client = new QueryClient()

  return render(
    <QueryClientProvider client={client}>
      <Page />
    </QueryClientProvider>,
  )
}

function bodies(method: string) {
  return requests
    .filter((request) => request.method === method)
    .map((request) => JSON.parse(request.data as string) as unknown)
}

function sectionOf(name: string) {
  return screen.getByRole('region', { name })
}

async function openRow(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.click(
    await screen.findByRole('button', { name: new RegExp(name) }),
  )

  return screen.findByRole('dialog')
}

describe('halaman kategori', () => {
  afterEach(async () => {
    jest.restoreAllMocks()
    await closeDb()
    await deleteDB(DB_NAME)
  })

  describe('daftar', () => {
    it('memisahkan Fleksibel dan Tetap dengan kalimat bantu, nama, dan jatah', async () => {
      serve({
        'GET /categories': (config) =>
          list(config, [sewa, makan, transport, lama]),
      })
      renderPage()

      const flexible = await screen.findByRole('region', { name: 'Fleksibel' })
      const fixed = sectionOf('Tetap')

      expect(flexible).toHaveTextContent(
        'Pengeluarannya dihitung dalam batas harian.',
      )
      expect(fixed).toHaveTextContent(
        'Tagihan rutin; tidak dihitung dalam batas harian.',
      )
      expect(
        within(flexible)
          .getAllByRole('listitem')
          .map((row) => row.textContent),
      ).toEqual([
        expect.stringMatching(
          /^Makan.*Jatah default periode berikutnya.*Rp\s1\.500\.000$/,
        ),
        'Transport',
      ])
      expect(within(fixed).getAllByRole('listitem')).toHaveLength(1)
      expect(screen.queryByText('Arisan')).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /hapus/i })).toBeNull()
    })

    it('toggle menampilkan kategori diarsipkan dengan penanda', async () => {
      const user = userEvent.setup()

      serve({ 'GET /categories': (config) => list(config, [sewa, lama]) })
      renderPage()

      await user.click(
        await screen.findByRole('checkbox', {
          name: 'Tampilkan yang diarsipkan',
        }),
      )

      const row = screen.getByText('Arisan').closest('li') as HTMLElement

      expect(row).toHaveTextContent('Diarsipkan')
      expect(sectionOf('Tetap')).toContainElement(row)
    })

    it('bagian tanpa isi menampilkan keterangan, bukan daftar kosong', async () => {
      serve({ 'GET /categories': (config) => list(config, [sewa]) })
      renderPage()

      expect(
        await screen.findByText('Belum ada kategori fleksibel.'),
      ).toBeVisible()
    })

    it('tanpa kategori sama sekali: keadaan kosong dengan aksi tambah', async () => {
      const user = userEvent.setup()

      serve({ 'GET /categories': (config) => list(config, []) })
      renderPage()

      expect(
        await screen.findByRole('heading', { name: 'Belum ada kategori' }),
      ).toBeVisible()

      await user.click(screen.getByRole('button', { name: 'Tambah kategori' }))

      expect(
        await screen.findByRole('dialog', { name: 'Tambah kategori' }),
      ).toBeVisible()
    })

    it('memuat: status; gagal: pesan dan tombol coba lagi', async () => {
      const user = userEvent.setup()
      let fail = true

      serve({
        'GET /categories': (config) =>
          fail ? networkError(config) : list(config, [makan]),
      })
      renderPage()

      expect(screen.getByRole('status')).toHaveTextContent('Memuat kategori')
      expect(
        await screen.findByRole('heading', {
          name: 'Kategori tidak bisa dimuat',
        }),
      ).toBeVisible()
      expect(screen.getByText(/Tidak dapat terhubung ke server/)).toBeVisible()

      fail = false
      await user.click(screen.getByRole('button', { name: 'Coba lagi' }))

      expect(await screen.findByText('Makan')).toBeVisible()
    })
  })

  describe('tambah', () => {
    it('mengirim nama, jenis, dan jatah lalu menampilkannya di bagian yang tepat', async () => {
      const user = userEvent.setup()
      const created: CategoryDto = makeCategory({
        id: 'baru',
        name: 'Listrik',
        kind: 'fixed',
        monthlyLimit: 450_000,
      })

      serve({
        'GET /categories': (config) => list(config, [makan]),
        'POST /categories': (config) => item(config, created),
      })
      renderPage()

      await user.click(await screen.findByRole('button', { name: 'Tambah' }))

      const dialog = await screen.findByRole('dialog', {
        name: 'Tambah kategori',
      })

      expect(dialog).toHaveTextContent(
        'Jatah default untuk periode berikutnya. Jatah periode ini diatur di layar Anggaran.',
      )
      expect(dialog).toHaveTextContent(
        'Pengeluarannya dihitung dalam batas harian.',
      )

      await user.type(within(dialog).getByLabelText('Nama'), '  Listrik ')
      await user.click(within(dialog).getByRole('radio', { name: 'Tetap' }))
      expect(dialog).toHaveTextContent(
        'Tagihan rutin; tidak dihitung dalam batas harian.',
      )
      await user.type(
        within(dialog).getByLabelText('Jatah bulanan (opsional)'),
        '450000',
      )
      await user.click(within(dialog).getByRole('button', { name: 'Simpan' }))

      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
      expect(bodies('post')).toEqual([
        { name: 'Listrik', kind: 'fixed', monthlyLimit: 450_000 },
      ])
      expect(within(sectionOf('Tetap')).getByText('Listrik')).toBeVisible()
    })

    it('jatah dikosongkan dikirim sebagai null', async () => {
      const user = userEvent.setup()

      serve({
        'GET /categories': (config) => list(config, [makan]),
        'POST /categories': (config) => item(config, makeCategory({ id: 'k' })),
      })
      renderPage()

      await user.click(await screen.findByRole('button', { name: 'Tambah' }))
      await user.type(await screen.findByLabelText('Nama'), 'Kopi')
      await user.click(screen.getByRole('button', { name: 'Simpan' }))

      await waitFor(() => expect(bodies('post')).toHaveLength(1))
      expect(bodies('post')[0]).toEqual({
        name: 'Kopi',
        kind: 'flexible',
        monthlyLimit: null,
      })
    })

    it('nama kosong dan jatah 0 ditolak di klien tanpa memanggil API', async () => {
      const user = userEvent.setup()

      serve({ 'GET /categories': (config) => list(config, [makan]) })
      renderPage()

      await user.click(await screen.findByRole('button', { name: 'Tambah' }))
      await user.type(
        await screen.findByLabelText('Jatah bulanan (opsional)'),
        '0',
      )
      await user.click(screen.getByRole('button', { name: 'Simpan' }))

      expect(screen.getByLabelText('Nama')).toBeInvalid()
      expect(screen.getByText('Nama kategori wajib diisi.')).toBeVisible()
      expect(
        screen.getByText('Jatah minimal Rp 1, atau kosongkan.'),
      ).toBeVisible()
      expect(requests.filter((r) => r.method === 'post')).toHaveLength(0)
    })

    it('409 categoryNameTaken tampil di field nama dan sheet tetap terbuka', async () => {
      const user = userEvent.setup()

      serve({
        'GET /categories': (config) => list(config, [makan]),
        'POST /categories': (config) =>
          httpError(config, 409, ['categoryNameTaken']),
      })
      renderPage()

      await user.click(await screen.findByRole('button', { name: 'Tambah' }))
      await user.type(await screen.findByLabelText('Nama'), 'makan')
      await user.click(screen.getByRole('button', { name: 'Simpan' }))

      const input = screen.getByLabelText('Nama')

      await waitFor(() => expect(input).toBeInvalid())
      expect(input).toHaveAccessibleDescription('Nama kategori sudah dipakai.')
      expect(screen.getByRole('dialog')).toBeVisible()
    })

    it('gangguan jaringan saat simpan menampilkan pesan form', async () => {
      const user = userEvent.setup()

      serve({
        'GET /categories': (config) => list(config, [makan]),
        'POST /categories': (config) => networkError(config),
      })
      renderPage()

      await user.click(await screen.findByRole('button', { name: 'Tambah' }))
      await user.type(await screen.findByLabelText('Nama'), 'Kopi')
      await user.click(screen.getByRole('button', { name: 'Simpan' }))

      expect(await screen.findByRole('alert')).toHaveTextContent(
        /Tidak dapat terhubung ke server/,
      )
    })

    it('Batal menutup sheet tanpa memanggil API', async () => {
      const user = userEvent.setup()

      serve({ 'GET /categories': (config) => list(config, [makan]) })
      renderPage()

      await user.click(await screen.findByRole('button', { name: 'Tambah' }))
      await user.click(await screen.findByRole('button', { name: 'Batal' }))

      expect(screen.queryByRole('dialog')).toBeNull()
      expect(requests.filter((r) => r.method === 'post')).toHaveLength(0)
    })
  })

  describe('ubah dan arsip', () => {
    it('membuka isian terisi dan hanya mengirim field yang berubah', async () => {
      const user = userEvent.setup()

      serve({
        'GET /categories': (config) => list(config, [makan]),
        'PATCH /categories/makan': (config) =>
          item(config, { ...makan, name: 'Makan siang' }),
      })
      renderPage()

      const dialog = await openRow(user, 'Makan')

      expect(dialog).toHaveAccessibleName('Ubah kategori')
      expect(within(dialog).getByLabelText('Nama')).toHaveValue('Makan')
      expect(
        within(dialog).getByRole('radio', { name: 'Fleksibel' }),
      ).toBeChecked()
      expect(
        within(dialog).getByLabelText('Jatah bulanan (opsional)'),
      ).toHaveValue('1.500.000')

      await user.clear(within(dialog).getByLabelText('Nama'))
      await user.type(within(dialog).getByLabelText('Nama'), 'Makan siang')
      await user.click(within(dialog).getByRole('button', { name: 'Simpan' }))

      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
      expect(bodies('patch')).toEqual([{ name: 'Makan siang' }])
      expect(screen.getByText('Makan siang')).toBeVisible()
    })

    it('mengosongkan jatah mengirim monthlyLimit null', async () => {
      const user = userEvent.setup()

      serve({
        'GET /categories': (config) => list(config, [makan]),
        'PATCH /categories/makan': (config) =>
          item(config, { ...makan, monthlyLimit: null }),
      })
      renderPage()

      const dialog = await openRow(user, 'Makan')

      await user.clear(
        within(dialog).getByLabelText('Jatah bulanan (opsional)'),
      )
      await user.click(within(dialog).getByRole('button', { name: 'Simpan' }))

      await waitFor(() =>
        expect(bodies('patch')).toEqual([{ monthlyLimit: null }]),
      )
    })

    it('tanpa perubahan: menutup tanpa memanggil API', async () => {
      const user = userEvent.setup()

      serve({ 'GET /categories': (config) => list(config, [makan]) })
      renderPage()

      const dialog = await openRow(user, 'Makan')

      await user.click(within(dialog).getByRole('button', { name: 'Simpan' }))

      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
      expect(requests.filter((r) => r.method === 'patch')).toHaveLength(0)
    })

    it('mengarsipkan lewat PATCH { archived: true } dan baris hilang dari daftar aktif', async () => {
      const user = userEvent.setup()

      serve({
        'GET /categories': (config) => list(config, [makan, transport]),
        'PATCH /categories/transport': (config) =>
          item(config, {
            ...transport,
            archivedAt: '2026-12-21T04:00:00.000Z',
          }),
      })
      renderPage()

      const dialog = await openRow(user, 'Transport')

      await user.click(
        within(dialog).getByRole('button', { name: 'Arsipkan kategori' }),
      )

      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
      expect(bodies('patch')).toEqual([{ archived: true }])
      expect(screen.queryByText('Transport')).not.toBeInTheDocument()
      expect(screen.getByText('Makan')).toBeVisible()
    })

    it('membuka arsip lewat PATCH { archived: false }', async () => {
      const user = userEvent.setup()

      serve({
        'GET /categories': (config) => list(config, [lama]),
        'PATCH /categories/lama': (config) =>
          item(config, { ...lama, archivedAt: null }),
      })
      renderPage()

      await user.click(
        await screen.findByRole('checkbox', {
          name: 'Tampilkan yang diarsipkan',
        }),
      )

      const dialog = await openRow(user, 'Arisan')

      await user.click(
        within(dialog).getByRole('button', { name: 'Buka arsip' }),
      )

      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
      expect(bodies('patch')).toEqual([{ archived: false }])
      expect(screen.getByText('Arisan').closest('li')).not.toHaveTextContent(
        'Diarsipkan',
      )
    })

    it('arsip gagal: pesan tampil dan sheet tetap terbuka', async () => {
      const user = userEvent.setup()

      serve({
        'GET /categories': (config) => list(config, [makan]),
        'PATCH /categories/makan': (config) =>
          httpError(config, 404, ['notFound']),
      })
      renderPage()

      const dialog = await openRow(user, 'Makan')

      await user.click(
        within(dialog).getByRole('button', { name: 'Arsipkan kategori' }),
      )

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Data tidak ditemukan.',
      )
      expect(screen.getByRole('dialog')).toBeVisible()
    })
  })

  describe('offline', () => {
    it('data dari cache: baca-saja, tombol tambah mati, baris tidak bisa diketuk', async () => {
      await put('categories', makan)
      await put('categories', sewa)
      jest.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
      serve({ 'GET /categories': (config) => networkError(config) })
      renderPage()

      expect(await screen.findByText('Makan')).toBeVisible()
      expect(screen.getByText('Sewa')).toBeVisible()
      expect(screen.getByRole('status')).toHaveTextContent('Mode baca-saja')
      expect(screen.getByRole('button', { name: 'Tambah' })).toBeDisabled()
      expect(screen.queryByRole('button', { name: /Makan/ })).toBeNull()
    })
  })
})
