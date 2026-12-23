import { devices } from '@playwright/test'
import type { Page } from '@playwright/test'

import type {
  NotificationSettings,
  PushPayloadKind,
} from '#/types/api/notifications'

import { pushTransactions } from './support/api.ts'
import { qaDate, qaInstant } from './support/clock.ts'
import { API_URL, WEB_URL } from './support/env.ts'
import {
  PushDevice,
  openNotifications,
  registeredEndpoints,
  routePushApi,
} from './support/push.ts'
import {
  apiData,
  callApi,
  expense,
  registerFlowUser,
  setBudget,
} from './support/scenario.ts'
import type { FlowUser } from './support/scenario.ts'
import { expect, test } from './support/test.ts'
import { recordExpense, signInViaUi } from './support/ui.ts'
import { FlowWorker } from './support/worker.ts'

// docs/flows/notifikasi.md. Dana fleksibel 3.000.000, sisa 20 hari → batas
// hari ini 150.000 (80% = 120.000).
// `chromium-headless-shell` (bawaan) selalu menolak izin notifikasi; Chromium
// penuh dalam mode headless baru menampilkannya. Terpasang lewat perintah yang
// sama (`playwright install chromium`).
test.use({ channel: 'chromium' })

type Request = Parameters<typeof registerFlowUser>[0]

const SWITCHES = [
  'Pemakaian 80%',
  'Batas terlewati',
  'Ringkasan malam',
  'Pengingat tagihan',
]

const TEST_NOTIFICATION = {
  title: 'Notifikasi uji',
  body: 'Notifikasi Batas Harian sudah aktif di perangkat ini.',
  tag: 'test',
}

const toggle = (page: Page, name: string) =>
  page.getByRole('switch', { name, exact: true })

const toggleLabel = (page: Page, name: string) =>
  page.locator('label').filter({ has: toggle(page, name) })

const summaryHour = (page: Page) => page.getByLabel('Jam ringkasan malam')

const enableButton = (page: Page) =>
  page.getByRole('button', { name: 'Aktifkan notifikasi' })

const deviceSection = (page: Page) =>
  page.getByRole('region', { name: 'Di perangkat ini' })

async function budgetedUser(request: Request) {
  const user = await registerFlowUser(request, 'notifikasi')

  await setBudget(request, user, { income: 3_000_000 })

  return user
}

/** Isi notifikasi terjadwal yang sampai ke `endpoint`, menurut jenis. */
async function sent(
  worker: FlowWorker,
  endpoint: string,
  ...kinds: PushPayloadKind[]
) {
  return (await worker.deliveries(endpoint))
    .filter(
      ({ status, payload }) => status === 201 && kinds.includes(payload.kind),
    )
    .map(({ payload }) => payload.body)
}

const settingsOf = (request: Request, user: FlowUser) =>
  apiData<NotificationSettings>(
    request,
    user,
    'GET',
    '/me/notification-settings',
  )

/** Tagihan tetap bulanan yang jatuh tempo pada hari ke-`day`. */
const createBill = (
  request: Request,
  user: FlowUser,
  name: string,
  amount: number,
  day: number,
) =>
  apiData(request, user, 'POST', '/recurring', {
    name,
    type: 'expense',
    accountId: user.account.id,
    categoryId: user.category('Listrik').id,
    amount,
    note: null,
    frequency: 'monthly',
    dayOfWeek: null,
    dayOfMonth: Number(qaDate(day).slice(8)),
    startOn: qaDate(),
  })

test('langkah 1–3: pengaturan bawaan, aktifkan, lalu notifikasi uji muncul dan membuka aplikasi', async ({
  context,
  page,
  request,
  worker,
}) => {
  const user = await budgetedUser(request)
  const device = await PushDevice.install(context, page, worker)

  await signInViaUi(page, user)
  await openNotifications(page)

  for (const name of SWITCHES) await expect(toggle(page, name)).toBeChecked()
  await expect(page.getByRole('switch')).toHaveCount(SWITCHES.length)
  await expect(summaryHour(page).locator('option:checked')).toHaveText('20.00')
  await expect(deviceSection(page)).toContainText('Belum aktif')
  expect(await device.permissionRequests()).toBe(0)

  await enableButton(page).click()
  await expect(
    page.getByText('Notifikasi aktif di perangkat ini.'),
  ).toBeVisible()
  expect(await device.permissionRequests()).toBe(1)

  const endpoint = (await device.endpoint()) as string

  expect(await registeredEndpoints(user.id)).toEqual([endpoint])

  // Tetap aktif setelah dimuat ulang.
  await page.reload()

  const send = page.getByRole('button', { name: 'Kirim notifikasi uji' })

  await send.click()
  await expect(page.getByText('Notifikasi uji terkirim.')).toBeVisible()

  const deliveries = await worker.deliveries(endpoint)

  expect(deliveries).toEqual([
    {
      endpoint,
      status: 201,
      payload: { kind: 'test', url: '/', ...TEST_NOTIFICATION },
    },
  ])
  await device.receive(deliveries[0].payload)
  expect(await device.notifications()).toEqual([TEST_NOTIFICATION])

  await expect(page).toHaveURL(`${WEB_URL}/profile/notifications`)
  await device.tapNotification()
  await expect(page).toHaveURL(`${WEB_URL}/`)
  await expect(page.getByTestId('daily-limit-value')).toHaveText('150.000')
  expect(await device.notifications()).toEqual([])
})

test('langkah 4: 80% lalu 100% masing-masing satu notifikasi, juga bila worker berjalan dua kali', async ({
  context,
  page,
  request,
  worker,
}) => {
  const user = await budgetedUser(request)
  const device = await PushDevice.install(context, page, worker)

  await signInViaUi(page, user)

  const endpoint = await device.activate()
  const limits = () => sent(worker, endpoint, 'limit80', 'limit100')
  const at80 =
    'Pemakaian hari ini sudah 80% dari batas (Rp 120.000 dari Rp 150.000)'
  const at100 = 'Batas hari ini terlewati (Rp 160.000 dari Rp 150.000)'

  await page.getByRole('link', { name: 'Beranda' }).click()
  await recordExpense(page, user, { amount: 119_000, category: 'Makan' })
  await worker.run()
  expect(await limits()).toEqual([])

  await recordExpense(page, user, { amount: 1_000, category: 'Makan' })
  await worker.run()
  await worker.run()
  expect(await limits()).toEqual([at80])

  await recordExpense(page, user, { amount: 40_000, category: 'Makan' })
  await worker.run()
  await worker.run()
  expect(await limits()).toEqual([at80, at100])

  await recordExpense(page, user, { amount: 50_000, category: 'Makan' })
  await worker.run()
  expect(await limits()).toEqual([at80, at100])

  // Di perangkat, peringatan 100% menggantikan 80% (tag sama).
  for (const { payload } of await worker.deliveries(endpoint)) {
    await device.receive(payload)
  }
  expect(await device.notifications()).toEqual([
    {
      title: 'Batas harian terlewati',
      body: at100,
      tag: `limit-${qaDate()}`,
    },
  ])
})

test('langkah 4: langsung melewati batas → hanya notifikasi 100%', async ({
  context,
  page,
  request,
  worker,
}) => {
  const user = await budgetedUser(request)
  const device = await PushDevice.install(context, page, worker)

  await signInViaUi(page, user)

  const endpoint = await device.activate()

  await pushTransactions(request, user, [expense(user, 'Makan', 151_000)])
  // Dua tick serentak: hanya satu yang mendapat kunci worker.
  await Promise.all([worker.run(), worker.run()])
  await worker.run()

  expect(await sent(worker, endpoint, 'limit80', 'limit100')).toEqual([
    'Batas hari ini terlewati (Rp 151.000 dari Rp 150.000)',
  ])
})

test('langkah 5: satu ringkasan pada jam ringkasan, mengikuti jam yang dipilih', async ({
  context,
  page,
  request,
  worker,
}) => {
  const user = await budgetedUser(request)
  const device = await PushDevice.install(context, page, worker)

  await pushTransactions(request, user, [expense(user, 'Makan', 30_000)])
  await signInViaUi(page, user)

  const endpoint = await device.activate()
  const summaries = () => sent(worker, endpoint, 'dailySummary')
  const summary =
    'Hari ini terpakai Rp 30.000 dari batas Rp 150.000. Sisa Rp 120.000'

  await worker.run(qaInstant(0, '19:55'))
  expect(await summaries()).toEqual([])

  await worker.run(qaInstant(0, '20:00'))
  await worker.run(qaInstant(0, '20:05'))
  await worker.run(qaInstant(0, '22:55'))
  expect(await summaries()).toEqual([summary])

  // Jam diubah ke 21.00: besok ringkasan baru datang mulai 21.00.
  await summaryHour(page).selectOption('21')
  await expect
    .poll(async () => (await settingsOf(request, user)).summaryHour)
    .toBe(21)
  await worker.run(qaInstant(1, '20:55'))
  expect(await summaries()).toEqual([summary])

  // Batas besok: (3.000.000 − 30.000) / 19 hari.
  await worker.run(qaInstant(1, '21:00'))
  expect(await summaries()).toEqual([
    summary,
    'Hari ini terpakai Rp 0 dari batas Rp 156.315. Sisa Rp 156.315',
  ])
})

test('langkah 6: satu pengingat gabungan untuk tagihan ≤ 2 hari, hanya pukul 08.00–12.00', async ({
  context,
  page,
  request,
  worker,
}) => {
  const user = await budgetedUser(request)
  const device = await PushDevice.install(context, page, worker)

  await createBill(request, user, 'Internet', 300_000, 1)
  await createBill(request, user, 'Listrik', 350_000, 2)
  await createBill(request, user, 'Kos', 1_500_000, 3)
  await signInViaUi(page, user)

  const endpoint = await device.activate()
  const reminders = () => sent(worker, endpoint, 'billReminder')

  await worker.run(qaInstant(0, '07:55'))
  await worker.run(qaInstant(0, '12:00'))
  expect(await reminders()).toEqual([])

  await worker.run(qaInstant(0, '08:00'))
  await worker.run(qaInstant(0, '08:05'))
  await worker.run(qaInstant(0, '11:55'))
  expect(await reminders()).toEqual([
    'Tagihan jatuh tempo: Internet Rp 300.000 (besok), Listrik Rp 350.000 (2 hari lagi)',
  ])

  // Mengetuknya membuka Transaksi berulang. Muat ulang dulu: service worker
  // hanya bisa mengarahkan halaman yang dimuat setelah ia terpasang.
  await page.reload()

  const [{ payload }] = await worker.deliveries(endpoint)

  await device.receive(payload)
  await device.tapNotification()
  await expect(page).toHaveURL(`${WEB_URL}/recurring`)
})

test('langkah 7: jenis yang dimatikan tidak dikirim, yang lain tetap', async ({
  context,
  page,
  request,
  worker,
}) => {
  const user = await budgetedUser(request)
  const device = await PushDevice.install(context, page, worker)

  await createBill(request, user, 'Internet', 300_000, 1)
  await signInViaUi(page, user)

  const endpoint = await device.activate()

  for (const name of ['Pemakaian 80%', 'Pengingat tagihan']) {
    await toggleLabel(page, name).click()
    await expect(toggle(page, name)).not.toBeChecked()
  }
  await expect
    .poll(() => settingsOf(request, user))
    .toEqual({
      limit80: false,
      limit100: true,
      dailySummary: true,
      summaryHour: 20,
      billReminder: false,
    })

  await page.reload()
  await expect(toggle(page, 'Pemakaian 80%')).not.toBeChecked()
  await expect(toggle(page, 'Pengingat tagihan')).not.toBeChecked()
  await expect(toggle(page, 'Batas terlewati')).toBeChecked()
  await expect(toggle(page, 'Ringkasan malam')).toBeChecked()

  await pushTransactions(request, user, [expense(user, 'Makan', 130_000)])
  await worker.run()
  await worker.run(qaInstant(0, '08:05'))
  expect(await worker.deliveries(endpoint)).toEqual([])

  await pushTransactions(request, user, [expense(user, 'Makan', 30_000)])
  await worker.run()
  await worker.run(qaInstant(0, '20:05'))
  expect(
    (await worker.deliveries(endpoint)).map(({ payload }) => payload.kind),
  ).toEqual(['limit100', 'dailySummary'])
})

test('langkah 8: keluar akun → perangkat tidak menerima notifikasi akun itu lagi', async ({
  context,
  page,
  request,
  worker,
}) => {
  const user = await budgetedUser(request)
  const device = await PushDevice.install(context, page, worker)

  await signInViaUi(page, user)

  const endpoint = await device.activate()

  await page.getByRole('link', { name: 'Profil' }).click()
  await page.getByRole('button', { name: 'Keluar', exact: true }).click()
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Keluar', exact: true })
    .click()
  await expect(page).toHaveURL(/\/sign-in/)

  expect(await registeredEndpoints(user.id)).toEqual([])
  expect(await device.endpoint()).toBeNull()

  await pushTransactions(request, user, [expense(user, 'Makan', 200_000)])
  await worker.run()
  await worker.run(qaInstant(0, '20:05'))
  expect(await worker.deliveries(endpoint)).toEqual([])
})

test('gagal: izin ditolak → cara mengaktifkan dijelaskan, tidak tampak aktif', async ({
  context,
  page,
  request,
  worker,
}) => {
  const user = await budgetedUser(request)
  const device = await PushDevice.install(context, page, worker, {
    answer: 'denied',
  })

  await signInViaUi(page, user)
  await openNotifications(page)
  await enableButton(page).click()

  await expect(deviceSection(page)).toContainText('Diblokir')
  await expect(deviceSection(page)).toContainText('buka pengaturan situs')
  await expect(
    page.getByRole('button', { name: 'Kirim notifikasi uji' }),
  ).toBeHidden()
  await expect(enableButton(page)).toBeHidden()
  expect(await device.permissionRequests()).toBe(1)
  expect(await device.endpoint()).toBeNull()
  expect(await registeredEndpoints(user.id)).toEqual([])
})

test('gagal: server tanpa kunci VAPID → "Notifikasi belum tersedia", halaman lain normal', async ({
  context,
  page,
  request,
  worker,
}) => {
  const bare = await FlowWorker.start({ vapid: false })

  try {
    const user = await budgetedUser(request)

    await PushDevice.install(context, page, worker)
    // Rute terakhir menang: endpoint push dilayani server tanpa VAPID.
    await routePushApi(context, bare)
    await signInViaUi(page, user)
    await openNotifications(page)

    await expect(deviceSection(page)).toContainText('Notifikasi belum tersedia')
    await expect(enableButton(page)).toBeHidden()
    for (const name of SWITCHES) await expect(toggle(page, name)).toBeChecked()

    const response = await request.post(
      `${bare.origin}/api/v1/me/push-subscriptions`,
      {
        headers: { Authorization: `Bearer ${user.accessToken}` },
        data: {
          endpoint: 'https://fcm.googleapis.com/fcm/send/qa-tanpa-vapid',
          keys: { p256dh: 'AAAA', auth: 'AAAA' },
        },
      },
    )

    expect(response.status()).toBe(503)
    expect(await response.json()).toMatchObject({
      errors: [{ code: 'pushNotConfigured' }],
    })

    // Worker tanpa VAPID melewati notifikasi, tetapi tidak gagal.
    expect(await bare.run()).toBe(true)

    await page.getByRole('link', { name: 'Beranda' }).click()
    await expect(page.getByTestId('daily-limit-value')).toHaveText('150.000')
  } finally {
    await bare.stop()
  }
})

test.describe('iPhone di Safari biasa', () => {
  test.use({ userAgent: devices['iPhone 15'].userAgent })

  test('gagal: iOS belum dipasang ke layar utama → panduan pasang, tanpa permintaan izin', async ({
    context,
    page,
    request,
    worker,
  }) => {
    const user = await budgetedUser(request)
    const device = await PushDevice.install(context, page, worker)

    await signInViaUi(page, user)
    await openNotifications(page)

    await expect(deviceSection(page)).toContainText('Perlu dipasang')
    await expect(deviceSection(page).getByRole('listitem')).toHaveText([
      /ketuk tombol Bagikan/,
      /Tambah ke Layar Utama/,
      /aktifkan notifikasi di sini/,
    ])
    await expect(enableButton(page)).toBeHidden()
    expect(await device.permissionRequests()).toBe(0)
  })
})

test('gagal: uji tanpa perangkat terdaftar → "Aktifkan notifikasi dulu"', async ({
  context,
  page,
  request,
  worker,
}) => {
  const user = await budgetedUser(request)
  const device = await PushDevice.install(context, page, worker)

  await signInViaUi(page, user)

  const endpoint = await device.activate()

  // Server melupakan perangkat ini, mis. dilepas dari perangkat lain.
  await callApi(request, user, 'DELETE', '/me/push-subscriptions', { endpoint })
  expect(await registeredEndpoints(user.id)).toEqual([])

  await page.getByRole('button', { name: 'Kirim notifikasi uji' }).click()
  await expect(deviceSection(page).getByRole('alert')).toContainText(
    'Aktifkan notifikasi dulu',
  )
  await expect(deviceSection(page)).toContainText('Belum aktif')
  await expect(enableButton(page)).toBeEnabled()
  expect(await worker.deliveries(endpoint)).toEqual([])
})

test('gagal: terlalu sering menguji (429) → pesan tunggu, tidak ada yang dikirim', async ({
  context,
  page,
  request,
  worker,
}) => {
  const user = await budgetedUser(request)
  const device = await PushDevice.install(context, page, worker)

  await signInViaUi(page, user)

  const endpoint = await device.activate()

  await page.route(`${API_URL}/me/notifications/test`, (route) =>
    route.fulfill({
      status: 429,
      headers: { 'Access-Control-Allow-Origin': WEB_URL, 'Retry-After': '30' },
      json: {
        type: 'clientError',
        errors: [{ code: 'tooManyRequests', detail: '', attr: null }],
        timestamp: new Date().toISOString(),
      },
    }),
  )
  await page.getByRole('button', { name: 'Kirim notifikasi uji' }).click()
  await expect(deviceSection(page).getByRole('alert')).toContainText(
    'Terlalu banyak percobaan. Tunggu sebentar lalu coba lagi.',
  )
  await expect(
    page.getByRole('button', { name: 'Kirim notifikasi uji' }),
  ).toBeEnabled()
  expect(await worker.deliveries(endpoint)).toEqual([])
})

test('gagal: akun lain masuk di peramban yang sama → akun lama berhenti menerima di perangkat itu', async ({
  context,
  page,
  request,
  worker,
}) => {
  const first = await budgetedUser(request)
  const second = await budgetedUser(request)
  const device = await PushDevice.install(context, page, worker)

  await signInViaUi(page, first)

  const firstEndpoint = await device.activate()

  // Sesi akun pertama berakhir tanpa keluar (mis. cookie kedaluwarsa), jadi
  // server masih menyimpan langganannya.
  await context.clearCookies()
  await page.goto('/')
  await expect(page).toHaveURL(/\/sign-in/)
  await signInViaUi(page, second)
  await expect.poll(() => device.endpoint()).toBeNull()

  const secondEndpoint = await device.activate()

  for (const user of [first, second]) {
    await pushTransactions(request, user, [
      expense(user, 'Makan', user === first ? 151_000 : 152_000),
    ])
  }
  await worker.run()

  // Kiriman untuk akun lama ditolak server push (410) dan langganannya dilepas.
  expect(await sent(worker, firstEndpoint, 'limit80', 'limit100')).toEqual([])
  expect(await registeredEndpoints(first.id)).toEqual([])
  expect(await sent(worker, secondEndpoint, 'limit80', 'limit100')).toEqual([
    'Batas hari ini terlewati (Rp 152.000 dari Rp 150.000)',
  ])
  expect(await registeredEndpoints(second.id)).toEqual([secondEndpoint])
})

test('gagal: endpoint yang sama didaftarkan akun lain → berpindah pemilik', async ({
  request,
  worker,
}) => {
  const first = await budgetedUser(request)
  const second = await budgetedUser(request)
  const endpoint = `https://fcm.googleapis.com/fcm/send/qa-${first.id}`
  const subscribe = async (user: FlowUser) =>
    (
      await request.post(`${worker.origin}/api/v1/me/push-subscriptions`, {
        headers: { Authorization: `Bearer ${user.accessToken}` },
        data: { endpoint, keys: { p256dh: 'AAAA', auth: 'AAAA' } },
      })
    ).status()

  expect(await subscribe(first)).toBe(201)
  expect(await subscribe(second)).toBe(200)
  expect(await registeredEndpoints(first.id)).toEqual([])
  expect(await registeredEndpoints(second.id)).toEqual([endpoint])

  await pushTransactions(request, first, [expense(first, 'Makan', 151_000)])
  await worker.run()
  expect(await worker.deliveries(endpoint)).toEqual([])
})

test('gagal: offline → pengaturan tidak bisa diubah dan pesan koneksi tampil', async ({
  context,
  page,
  request,
  worker,
}) => {
  const user = await budgetedUser(request)
  const device = await PushDevice.install(context, page, worker)

  await signInViaUi(page, user)
  await device.activate()
  await context.setOffline(true)

  await expect(page.getByText('Kamu sedang offline.')).toBeVisible()
  for (const name of SWITCHES) await expect(toggle(page, name)).toBeDisabled()
  await expect(summaryHour(page)).toBeDisabled()
  await expect(
    page.getByRole('button', { name: 'Kirim notifikasi uji' }),
  ).toBeDisabled()

  await context.setOffline(false)
  for (const name of SWITCHES) await expect(toggle(page, name)).toBeEnabled()
  expect(await settingsOf(request, user)).toMatchObject({
    limit80: true,
    summaryHour: 20,
  })
})

test('gagal: menyimpan pengaturan gagal → saklar kembali ke nilai server', async ({
  context,
  page,
  request,
  worker,
}) => {
  const user = await budgetedUser(request)

  await PushDevice.install(context, page, worker)
  await signInViaUi(page, user)
  await openNotifications(page)
  await expect(toggle(page, 'Ringkasan malam')).toBeChecked()

  await page.route(`${API_URL}/me/notification-settings`, (route) =>
    route.request().method() === 'PUT'
      ? route.abort('connectionfailed')
      : route.fallback(),
  )
  await toggleLabel(page, 'Ringkasan malam').click()
  await expect(page.getByRole('main').getByRole('alert')).toContainText(
    'Pengaturan dikembalikan.',
  )
  await expect(toggle(page, 'Ringkasan malam')).toBeChecked()
  expect((await settingsOf(request, user)).dailySummary).toBe(true)
})

test('akses tanpa login → 401', async ({ request, worker }) => {
  for (const [method, path] of [
    ['GET', '/push/config'],
    ['GET', '/me/notification-settings'],
    ['PUT', '/me/notification-settings'],
    ['POST', '/me/push-subscriptions'],
    ['POST', '/me/notifications/test'],
  ]) {
    const response = await request.fetch(`${worker.origin}/api/v1${path}`, {
      method,
    })

    expect(response.status(), `${method} ${path}`).toBe(401)
  }
})
