import '../../lib/db/structured-clone'
import 'fake-indexeddb/auto'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { deleteDB } from 'idb'

import { closeDb } from '#/lib/db/database'
import { ensureOwner } from '#/lib/db/owner'
import { DB_NAME, PUSH_ENDPOINT_KEY } from '#/lib/db/schema'
import { kvGet, kvSet } from '#/lib/db/stores'
import { ApiError } from '#/lib/errors/api-error'
import { errorMessages } from '#/lib/errors/map'
import {
  fetchNotificationSettings,
  fetchPushConfig,
  registerPushSubscription,
  sendTestNotification,
  unregisterPushSubscription,
  updateNotificationSettings,
} from '#/lib/notifications/api'
import { SERVICE_WORKER_TIMEOUT_MS } from '#/lib/pwa/push'
import { Route } from '#/routes/(authenticated)/profile/notifications'
import type { NotificationSettings } from '#/types/api/notifications'

import {
  OTHER_VAPID_KEY,
  VAPID_KEY,
  installFakePush,
  keyBytes,
  nextEndpoint,
  resetDevice,
  setDevice,
  uninstallFakePush,
} from '../../lib/pwa/fake-push'

jest.mock('#/lib/notifications/api', () => ({
  fetchPushConfig: jest.fn(),
  fetchNotificationSettings: jest.fn(),
  updateNotificationSettings: jest.fn(),
  registerPushSubscription: jest.fn(),
  unregisterPushSubscription: jest.fn(),
  sendTestNotification: jest.fn(),
}))

const mockConfig = jest.mocked(fetchPushConfig)
const mockSettings = jest.mocked(fetchNotificationSettings)
const mockUpdate = jest.mocked(updateNotificationSettings)
const mockRegister = jest.mocked(registerPushSubscription)
const mockUnregister = jest.mocked(unregisterPushSubscription)
const mockTest = jest.mocked(sendTestNotification)

const NotificationsPage = Route.options.component as React.ComponentType

const USER_ID = '11111111-1111-4111-8111-111111111111'

const DEFAULTS: NotificationSettings = {
  limit80: true,
  limit100: true,
  dailySummary: true,
  summaryHour: 20,
  billReminder: true,
}

function apiError(status: number, code: string) {
  return new ApiError(
    {
      type: status === 409 ? 'conflictError' : 'clientError',
      errors: [{ code, detail: code, attr: null }],
      timestamp: '2026-12-23T03:00:00.000Z',
    },
    status,
  )
}

function deferred<T>() {
  let resolve: (value: T) => void = () => undefined
  let reject: (reason: unknown) => void = () => undefined
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })

  return { promise, resolve, reject }
}

function setOnline(online: boolean) {
  jest.spyOn(navigator, 'onLine', 'get').mockReturnValue(online)
  act(() => {
    window.dispatchEvent(new Event(online ? 'online' : 'offline'))
  })
}

async function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })

  await act(async () => {
    render(
      <QueryClientProvider client={queryClient}>
        <NotificationsPage />
      </QueryClientProvider>,
    )
  })
}

function deviceSection() {
  return screen.getByRole('region', { name: 'Di perangkat ini' })
}

/** Langganan peramban yang sudah didaftarkan akun ini. */
async function activeDevice() {
  const existing = { endpoint: nextEndpoint(), key: VAPID_KEY }
  const browser = installFakePush({ permission: 'granted', existing })

  await kvSet(PUSH_ENDPOINT_KEY, existing.endpoint)

  return browser
}

describe('routes/(authenticated)/profile/notifications', () => {
  beforeEach(async () => {
    jest.clearAllMocks()
    mockConfig.mockResolvedValue({ vapidPublicKey: VAPID_KEY })
    mockSettings.mockResolvedValue(DEFAULTS)
    mockUpdate.mockImplementation((settings) => Promise.resolve(settings))
    mockRegister.mockResolvedValue({
      id: 'sub-1',
      endpoint: 'x',
      userAgent: null,
      createdAt: '2026-12-23T03:00:00.000Z',
    })
    mockUnregister.mockResolvedValue(undefined)
    await ensureOwner(USER_ID)
  })

  afterEach(async () => {
    jest.useRealTimers()
    jest.restoreAllMocks()
    // onlineManager TanStack Query bersifat global: kembalikan ke online.
    act(() => {
      window.dispatchEvent(new Event('online'))
    })
    uninstallFakePush()
    resetDevice()
    await closeDb()
    await deleteDB(DB_NAME)
  })

  describe('jenis notifikasi', () => {
    it('menampilkan empat saklar dan jam ringkasan bawaan', async () => {
      installFakePush()
      await renderPage()

      for (const name of [
        'Pemakaian 80%',
        'Batas terlewati',
        'Ringkasan malam',
        'Pengingat tagihan',
      ]) {
        expect(await screen.findByRole('switch', { name })).toBeChecked()
      }

      const hour = screen.getByRole('combobox', { name: 'Jam ringkasan malam' })

      expect(hour).toHaveValue('20')
      expect(within(hour).getAllByRole('option')).toHaveLength(24)
      expect(within(hour).getByRole('option', { name: '00.00' })).toBeVisible()
      expect(within(hour).getByRole('option', { name: '23.00' })).toBeVisible()
    })

    it('mematikan satu jenis mengirim pengaturan lengkap', async () => {
      installFakePush()
      await renderPage()

      await userEvent.click(
        await screen.findByRole('switch', { name: 'Ringkasan malam' }),
      )

      await waitFor(() =>
        expect(mockUpdate).toHaveBeenCalledWith({
          ...DEFAULTS,
          dailySummary: false,
        }),
      )
      expect(
        screen.getByRole('switch', { name: 'Ringkasan malam' }),
      ).not.toBeChecked()
      expect(
        screen.getByRole('combobox', { name: 'Jam ringkasan malam' }),
      ).toBeDisabled()
    })

    it('dua perubahan cepat tidak saling menimpa', async () => {
      installFakePush()

      const first = deferred<NotificationSettings>()

      mockUpdate.mockImplementationOnce(() => first.promise)
      await renderPage()

      await userEvent.click(
        await screen.findByRole('switch', { name: 'Pemakaian 80%' }),
      )
      await userEvent.selectOptions(
        screen.getByRole('combobox', { name: 'Jam ringkasan malam' }),
        '21',
      )

      // Perubahan kedua menunggu yang pertama selesai.
      expect(mockUpdate).toHaveBeenCalledTimes(1)

      await act(async () => {
        first.resolve({ ...DEFAULTS, limit80: false })
        await first.promise
      })

      await waitFor(() => expect(mockUpdate).toHaveBeenCalledTimes(2))
      expect(mockUpdate.mock.calls[0][0]).toEqual({
        ...DEFAULTS,
        limit80: false,
      })
      expect(mockUpdate.mock.calls[1][0]).toEqual({
        ...DEFAULTS,
        limit80: false,
        summaryHour: 21,
      })
      await waitFor(() =>
        expect(
          screen.getByRole('combobox', { name: 'Jam ringkasan malam' }),
        ).toHaveValue('21'),
      )
      expect(
        screen.getByRole('switch', { name: 'Pemakaian 80%' }),
      ).not.toBeChecked()
    })

    it('gagal disimpan: saklar kembali dan pesan tampil', async () => {
      installFakePush()
      mockUpdate.mockRejectedValue(apiError(500, 'internalError'))
      await renderPage()

      await userEvent.click(
        await screen.findByRole('switch', { name: 'Pengingat tagihan' }),
      )

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Pengaturan dikembalikan.',
      )
      expect(
        screen.getByRole('switch', { name: 'Pengingat tagihan' }),
      ).toBeChecked()
    })

    it('gagal dimuat: pesan dan coba lagi', async () => {
      installFakePush()
      mockSettings.mockRejectedValueOnce(apiError(500, 'internalError'))
      await renderPage()

      expect(
        await screen.findByText('Pengaturan notifikasi belum bisa dimuat'),
      ).toBeInTheDocument()

      await userEvent.click(screen.getByRole('button', { name: 'Coba lagi' }))

      expect(
        await screen.findByRole('switch', { name: 'Pemakaian 80%' }),
      ).toBeChecked()
    })

    it('offline: pesan koneksi, saklar dan tombol aktifkan tidak bisa dipakai', async () => {
      installFakePush()
      await renderPage()
      await screen.findByRole('switch', { name: 'Pemakaian 80%' })
      await within(deviceSection()).findByRole('button', {
        name: 'Aktifkan notifikasi',
      })

      setOnline(false)

      expect(
        screen.getByText(/Kamu sedang offline\. Mengaktifkan/),
      ).toHaveAttribute('role', 'status')
      for (const control of screen.getAllByRole('switch')) {
        expect(control).toBeDisabled()
      }
      expect(
        within(deviceSection()).getByRole('button', {
          name: 'Aktifkan notifikasi',
        }),
      ).toBeDisabled()
    })
  })

  describe('di perangkat ini', () => {
    it('aktifkan: izin diminta dari klik, perangkat terdaftar, lalu aktif', async () => {
      const browser = installFakePush()

      await renderPage()

      const button = await within(deviceSection()).findByRole('button', {
        name: 'Aktifkan notifikasi',
      })

      await waitFor(() => expect(button).toBeEnabled())
      expect(within(deviceSection()).getByText('Belum aktif')).toBeVisible()

      await userEvent.click(button)

      expect(
        await within(deviceSection()).findByText(
          'Notifikasi aktif di perangkat ini.',
        ),
      ).toHaveAttribute('role', 'status')
      expect(browser.requestPermission).toHaveBeenCalledTimes(1)
      expect(mockRegister).toHaveBeenCalledWith(
        expect.objectContaining({ endpoint: browser.subscription?.endpoint }),
      )
      expect(within(deviceSection()).getByText('Aktif')).toBeVisible()
      expect(
        within(deviceSection()).getByRole('button', {
          name: 'Kirim notifikasi uji',
        }),
      ).toBeEnabled()
    })

    it('izin ditolak: cara mengaktifkan lagi tampil dan tidak tampak aktif', async () => {
      installFakePush({ answer: 'denied' })
      await renderPage()

      const button = await within(deviceSection()).findByRole('button', {
        name: 'Aktifkan notifikasi',
      })

      await waitFor(() => expect(button).toBeEnabled())
      await userEvent.click(button)

      expect(
        await within(deviceSection()).findByText(/diblokir di peramban ini/),
      ).toHaveTextContent('izinkan Notifikasi, lalu muat ulang halaman ini')
      expect(within(deviceSection()).getByText('Diblokir')).toBeVisible()
      expect(within(deviceSection()).queryByText('Aktif')).toBeNull()
      expect(mockRegister).not.toHaveBeenCalled()
    })

    it('pendaftaran server gagal: pesan tampil, langganan peramban dicabut', async () => {
      const browser = installFakePush()

      mockRegister.mockRejectedValue(apiError(400, 'pushEndpointNotAllowed'))
      await renderPage()

      const button = await within(deviceSection()).findByRole('button', {
        name: 'Aktifkan notifikasi',
      })

      await waitFor(() => expect(button).toBeEnabled())
      await userEvent.click(button)

      expect(
        await within(deviceSection()).findByRole('alert'),
      ).toHaveTextContent(errorMessages.pushEndpointNotAllowed)
      expect(browser.subscription).toBeNull()
      expect(within(deviceSection()).getByText('Belum aktif')).toBeVisible()
      await expect(kvGet(PUSH_ENDPOINT_KEY)).resolves.toBeUndefined()
    })

    it('kunci server berganti: tampil belum aktif, Aktifkan membuat langganan baru', async () => {
      const existing = { endpoint: nextEndpoint(), key: OTHER_VAPID_KEY }
      const browser = installFakePush({ permission: 'granted', existing })
      const old = browser.subscription

      await kvSet(PUSH_ENDPOINT_KEY, existing.endpoint)
      await renderPage()

      const button = await within(deviceSection()).findByRole('button', {
        name: 'Aktifkan notifikasi',
      })

      expect(within(deviceSection()).getByText('Belum aktif')).toBeVisible()

      await userEvent.click(button)

      expect(await within(deviceSection()).findByText('Aktif')).toBeVisible()
      expect(old?.unsubscribe).toHaveBeenCalledTimes(1)
      expect(browser.subscribe).toHaveBeenCalledWith({
        userVisibleOnly: true,
        applicationServerKey: keyBytes(VAPID_KEY),
      })
    })

    it('server tanpa kunci VAPID: "Notifikasi belum tersedia", pengaturan lain tetap tampil', async () => {
      installFakePush()
      mockConfig.mockResolvedValue({ vapidPublicKey: null })
      await renderPage()

      expect(
        await within(deviceSection()).findByText(/Notifikasi belum tersedia/),
      ).toBeVisible()
      expect(
        within(deviceSection()).queryByRole('button', {
          name: 'Aktifkan notifikasi',
        }),
      ).toBeNull()
      expect(
        await screen.findByRole('switch', { name: 'Pemakaian 80%' }),
      ).toBeEnabled()
    })

    it('iPhone belum dipasang: panduan pasang tampil tanpa meminta izin', async () => {
      const browser = installFakePush()

      setDevice('iphone')
      await renderPage()

      expect(
        await within(deviceSection()).findByText(/Tambah ke Layar Utama/),
      ).toBeVisible()
      expect(within(deviceSection()).getByText('Perlu dipasang')).toBeVisible()
      expect(
        within(deviceSection()).queryByRole('button', {
          name: 'Aktifkan notifikasi',
        }),
      ).toBeNull()
      expect(browser.requestPermission).not.toHaveBeenCalled()
    })

    it('peramban tanpa Push API: tidak didukung', async () => {
      await renderPage()

      expect(
        await within(deviceSection()).findByText(/belum mendukung notifikasi/),
      ).toBeVisible()
    })

    it('service worker tidak ada: pesan jelas setelah batas waktu, tidak menggantung', async () => {
      jest.useFakeTimers()
      installFakePush({ serviceWorker: 'missing' })
      await renderPage()

      expect(
        within(deviceSection()).getByText(
          'Memeriksa notifikasi di perangkat ini…',
        ),
      ).toBeVisible()

      await act(async () => {
        await jest.advanceTimersByTimeAsync(SERVICE_WORKER_TIMEOUT_MS)
      })

      expect(
        within(deviceSection()).getByText(/belum siap di perangkat ini/),
      ).toBeVisible()
      expect(
        within(deviceSection()).getByRole('button', { name: 'Periksa lagi' }),
      ).toBeVisible()
    })

    it('uji: hasil tampil dalam kalimat biasa', async () => {
      await activeDevice()
      mockTest.mockResolvedValue({ sent: 2, removed: 1, failed: 0 })
      await renderPage()

      await userEvent.click(
        await within(deviceSection()).findByRole('button', {
          name: 'Kirim notifikasi uji',
        }),
      )

      expect(
        await within(deviceSection()).findByRole('status'),
      ).toHaveTextContent(
        'Notifikasi uji terkirim ke 2 perangkat. Seharusnya muncul sebentar lagi. 1 perangkat lama sudah tidak aktif, jadi dilepas dari akunmu.',
      )
    })

    it('uji tanpa perangkat terdaftar: "Aktifkan notifikasi dulu" dan bisa diaktifkan ulang', async () => {
      const browser = await activeDevice()

      mockTest.mockRejectedValue(apiError(409, 'noPushSubscription'))
      await renderPage()

      await userEvent.click(
        await within(deviceSection()).findByRole('button', {
          name: 'Kirim notifikasi uji',
        }),
      )

      expect(
        await within(deviceSection()).findByRole('alert'),
      ).toHaveTextContent('Aktifkan notifikasi dulu.')
      expect(
        await within(deviceSection()).findByRole('button', {
          name: 'Aktifkan notifikasi',
        }),
      ).toBeEnabled()
      expect(browser.subscription).toBeNull()
    })

    it('matikan: dihapus di server dan dicabut di peramban', async () => {
      const browser = await activeDevice()
      const endpoint = browser.subscription?.endpoint

      await renderPage()

      await userEvent.click(
        await within(deviceSection()).findByRole('button', { name: 'Matikan' }),
      )

      expect(
        await within(deviceSection()).findByText(
          'Notifikasi di perangkat ini dimatikan.',
        ),
      ).toBeVisible()
      expect(mockUnregister).toHaveBeenCalledWith(endpoint)
      expect(browser.subscription).toBeNull()
      expect(within(deviceSection()).getByText('Belum aktif')).toBeVisible()
    })
  })
})
