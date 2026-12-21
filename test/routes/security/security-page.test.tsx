import '../../lib/db/structured-clone'
import 'fake-indexeddb/auto'
import { webcrypto } from 'node:crypto'
import { TextEncoder } from 'node:util'

import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { deleteDB } from 'idb'

import { closeDb } from '#/lib/db/database'
import { DB_NAME } from '#/lib/db/schema'
import { kvGet } from '#/lib/db/stores'
import {
  MAX_PIN_ATTEMPTS,
  PIN_KV_KEY,
  getPinStatus,
  setPin,
  verifyPin,
} from '#/lib/lock/pin'
import type * as PinModule from '#/lib/lock/pin'
import type { PinRecord, PinStatus } from '#/lib/lock/pin'
import { SecurityPage } from '#/routes/(authenticated)/security/-components/security-page'

// jsdom tidak punya `crypto.subtle` dan `TextEncoder`; pakai milik Node.
Object.defineProperty(globalThis, 'crypto', {
  value: webcrypto,
  configurable: true,
})
Object.defineProperty(globalThis, 'TextEncoder', {
  value: TextEncoder,
  configurable: true,
})

// Pembungkus jest.fn meneruskan ke implementasi asli; dipakai untuk memaksa
// kegagalan atau menahan pembacaan status pada tes tertentu.
jest.mock('#/lib/lock/pin', () => {
  const actual = jest.requireActual<typeof PinModule>('#/lib/lock/pin')

  return {
    ...actual,
    setPin: jest.fn(actual.setPin),
    getPinStatus: jest.fn(actual.getPinStatus),
  }
})

const mockSetPin = jest.mocked(setPin)
const mockGetPinStatus = jest.mocked(getPinStatus)

const OLD_PIN = '135790'
const NEW_PIN = '246801'

function setup() {
  const user = userEvent.setup({ delay: null })

  render(<SecurityPage />)

  return user
}

async function typePin(user: ReturnType<typeof userEvent.setup>, pin: string) {
  await user.keyboard(pin)
}

async function openChangeFlow(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('button', { name: /Ubah PIN/ }))
}

async function waitForBusyToEnd() {
  await screen.findByRole('group', { name: /PIN/ })
  await expect(
    screen.findByRole('group', { busy: false }),
  ).resolves.toBeInTheDocument()
}

afterEach(async () => {
  jest.clearAllMocks()
  await closeDb()
  await deleteDB(DB_NAME)
})

describe('SecurityPage: belum ada PIN', () => {
  it('membuat PIN lewat dua langkah dan menyimpannya sebagai hash', async () => {
    const user = setup()

    expect(
      await screen.findByRole('heading', { name: 'Buat PIN' }),
    ).toBeVisible()
    expect(screen.getByText('Langkah 1 dari 2')).toBeVisible()
    expect(
      screen.getByRole('group', { name: 'Buat PIN 6 digit' }),
    ).toBeVisible()

    await typePin(user, OLD_PIN)

    expect(screen.getByText('Langkah 2 dari 2')).toBeVisible()
    expect(screen.getByRole('group', { name: 'Ulangi PIN' })).toBeVisible()

    await typePin(user, OLD_PIN)

    expect(await screen.findByRole('status')).toHaveTextContent(
      'PIN berhasil dibuat.',
    )
    expect(screen.getByRole('button', { name: /Ubah PIN/ })).toBeEnabled()

    const record = await kvGet<PinRecord>(PIN_KV_KEY)

    expect(record).toMatchObject({ iterations: 210_000, failedAttempts: 0 })
    expect(JSON.stringify(record)).not.toContain(OLD_PIN)
    expect(await verifyPin(OLD_PIN)).toEqual({ ok: true })
  })

  it('PIN ulangan yang beda mengembalikan ke langkah 1 tanpa menyimpan', async () => {
    const user = setup()

    await screen.findByRole('group', { name: 'Buat PIN 6 digit' })
    await typePin(user, OLD_PIN)
    await typePin(user, NEW_PIN)

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'PIN tidak sama. Buat PIN dari awal.',
    )
    expect(screen.getByText('Langkah 1 dari 2')).toBeVisible()
    expect(
      screen.getByRole('group', { name: 'Buat PIN 6 digit' }),
    ).toBeVisible()
    expect(await kvGet(PIN_KV_KEY)).toBeUndefined()

    // Pengulangan dari awal tetap bisa berhasil.
    await typePin(user, NEW_PIN)
    await typePin(user, NEW_PIN)

    expect(await screen.findByRole('status')).toHaveTextContent(
      'PIN berhasil dibuat.',
    )
    expect(await verifyPin(NEW_PIN)).toEqual({ ok: true })
  })

  it('menampilkan error bila PIN gagal disimpan dan pad bisa dipakai lagi', async () => {
    const user = setup()

    await screen.findByRole('group', { name: 'Buat PIN 6 digit' })
    mockSetPin.mockRejectedValueOnce(new Error('idb'))
    await typePin(user, OLD_PIN)
    await typePin(user, OLD_PIN)

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'PIN tidak bisa diproses di perangkat ini. Coba lagi.',
    )
    expect(screen.getByRole('button', { name: '1' })).toBeEnabled()
  })
})

describe('SecurityPage: PIN sudah ada', () => {
  beforeEach(async () => {
    await setPin(OLD_PIN)
  })

  it('menampilkan ringkasan dengan aksi Ubah PIN dan tanpa pad', async () => {
    setup()

    expect(
      await screen.findByRole('heading', { name: 'PIN aplikasi' }),
    ).toBeVisible()
    expect(screen.getByRole('button', { name: /Ubah PIN/ })).toBeEnabled()
    expect(screen.queryByRole('group')).not.toBeInTheDocument()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('mengubah PIN: PIN lama wajib benar, lalu PIN baru dua kali', async () => {
    const user = setup()

    await openChangeFlow(user)

    expect(screen.getByText('Langkah 1 dari 3')).toBeVisible()

    await typePin(user, NEW_PIN)

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'PIN salah. Sisa 4 percobaan.',
    )
    expect(screen.getByText('Langkah 1 dari 3')).toBeVisible()
    expect((await kvGet<PinRecord>(PIN_KV_KEY))?.failedAttempts).toBe(1)

    await waitForBusyToEnd()
    await typePin(user, OLD_PIN)

    expect(
      await screen.findByRole('group', { name: 'Masukkan PIN baru' }),
    ).toBeVisible()
    expect(screen.getByText('Langkah 2 dari 3')).toBeVisible()

    await typePin(user, NEW_PIN)

    expect(screen.getByRole('group', { name: 'Ulangi PIN baru' })).toBeVisible()

    await typePin(user, NEW_PIN)

    expect(await screen.findByRole('status')).toHaveTextContent(
      'PIN berhasil diubah.',
    )
    expect(await verifyPin(OLD_PIN)).toMatchObject({ reason: 'wrong' })
    expect(await verifyPin(NEW_PIN)).toEqual({ ok: true })
  })

  it('Batal kembali ke ringkasan tanpa mengubah PIN', async () => {
    const user = setup()

    await openChangeFlow(user)
    await user.click(screen.getByRole('button', { name: 'Batal' }))

    expect(
      await screen.findByRole('heading', { name: 'PIN aplikasi' }),
    ).toBeVisible()
    expect(await verifyPin(OLD_PIN)).toEqual({ ok: true })
  })

  it(`mengunci pad setelah ${MAX_PIN_ATTEMPTS} PIN lama salah`, async () => {
    const user = setup()

    await openChangeFlow(user)

    for (let attempt = 1; attempt < MAX_PIN_ATTEMPTS; attempt += 1) {
      await typePin(user, NEW_PIN)
      await screen.findByText(
        `PIN salah. Sisa ${MAX_PIN_ATTEMPTS - attempt} percobaan.`,
      )
      await waitForBusyToEnd()
    }

    await typePin(user, NEW_PIN)

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'PIN salah terlalu sering',
    )
    expect(screen.getByRole('button', { name: '1' })).toBeDisabled()
    expect((await kvGet<PinRecord>(PIN_KV_KEY))?.failedAttempts).toBe(5)
  })

  it('Batal setelah PIN lama salah berturut-turut memuat ulang status: terkunci', async () => {
    const user = setup()

    await openChangeFlow(user)

    for (let attempt = 1; attempt < MAX_PIN_ATTEMPTS; attempt += 1) {
      await typePin(user, NEW_PIN)
      await screen.findByText(
        `PIN salah. Sisa ${MAX_PIN_ATTEMPTS - attempt} percobaan.`,
      )
      await waitForBusyToEnd()
    }

    await typePin(user, NEW_PIN)
    await screen.findByText(/PIN salah terlalu sering/)
    await user.click(screen.getByRole('button', { name: 'Batal' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'PIN salah terlalu sering',
    )
    expect(screen.getByRole('button', { name: /Ubah PIN/ })).toBeDisabled()
    expect(mockGetPinStatus).toHaveBeenCalledTimes(2)
  })

  it('PIN yang sudah terkunci menonaktifkan Ubah PIN dan menjelaskan alasannya', async () => {
    for (let attempt = 0; attempt < MAX_PIN_ATTEMPTS; attempt += 1) {
      await verifyPin(NEW_PIN)
    }

    setup()

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'PIN salah terlalu sering',
    )
    expect(screen.getByRole('button', { name: /Ubah PIN/ })).toBeDisabled()
  })
})

describe('SecurityPage: kondisi lain', () => {
  it('menampilkan Memuat saat status dibaca', async () => {
    let resolve: (value: PinStatus) => void = () => undefined

    mockGetPinStatus.mockReturnValueOnce(
      new Promise((done) => (resolve = done)),
    )
    setup()

    expect(screen.getByRole('status')).toHaveTextContent('Memuat')

    resolve({ configured: false, failedAttempts: 0, locked: false })

    expect(
      await screen.findByRole('group', { name: 'Buat PIN 6 digit' }),
    ).toBeVisible()
  })

  it('error baca menampilkan pesan dan Coba lagi memuat ulang', async () => {
    const user = userEvent.setup()

    mockGetPinStatus.mockRejectedValueOnce(new Error('idb'))
    render(<SecurityPage />)

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Pengaturan PIN gagal dibaca dari perangkat.',
    )

    await user.click(screen.getByRole('button', { name: 'Coba lagi' }))

    expect(
      await screen.findByRole('group', { name: 'Buat PIN 6 digit' }),
    ).toBeVisible()
  })

  it('tanpa WebCrypto (bukan HTTPS) menampilkan pesan dan tidak ada pad', async () => {
    Object.defineProperty(globalThis, 'crypto', {
      value: {},
      configurable: true,
    })

    try {
      render(<SecurityPage />)

      expect(await screen.findByRole('alert')).toHaveTextContent('HTTPS')
      expect(screen.queryByRole('group')).not.toBeInTheDocument()
    } finally {
      Object.defineProperty(globalThis, 'crypto', {
        value: webcrypto,
        configurable: true,
      })
    }
  })
})
