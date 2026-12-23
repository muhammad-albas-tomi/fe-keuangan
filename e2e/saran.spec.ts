import type { Page } from '@playwright/test'

import type { AdviceDto } from '#/types/api/advice'
import type { DailyLimitDto } from '#/types/api/daily-limit'
import type { GoalDto } from '#/types/api/goal'

import { pushTransactions } from './support/api.ts'
import { qaDate, qaInstant } from './support/clock.ts'
import { sql } from './support/db.ts'
import { API_URL, WEB_URL } from './support/env.ts'
import {
  apiData,
  callApi,
  expense,
  registerFlowUser,
  setBudget,
  setTrackingStart,
} from './support/scenario.ts'
import type { FlowUser } from './support/scenario.ts'
import { expect, test } from './support/test.ts'
import { recordExpense, rupiah, signInViaUi } from './support/ui.ts'

// docs/flows/saran.md. Angka dasar: pemasukan 4.000.000 − tagihan 1.000.000 =
// dana fleksibel 3.000.000; sisa 20 hari → batas hari ini 150.000.
const envelopeEmpty = (used: number, allocated: number) =>
  `Amplop Makan sudah habis: terpakai ${rupiah(used)} dari jatah ${rupiah(allocated)}. Pindahkan jatah atau tahan pengeluaran kategori ini.`

const ENVELOPE_EMPTY = envelopeEmpty(200_000, 200_000)

const adviceCard = (page: Page) =>
  page.getByRole('region', { name: 'Saran untukmu' })

const adviceMessages = (page: Page) =>
  adviceCard(page).getByRole('listitem').locator('p:first-child')

const dailyLimit = (page: Page) => page.getByTestId('daily-limit-value')

/** Saran tersimpan sebagai `<hari relatif>:<kode>`, urut tanggal lalu prioritas. */
async function adviceLog(user: FlowUser) {
  const priority = ['R05', 'R01', 'R03', 'R04', 'R02']
  const rows = await sql<{ ruleCode: string; shownOn: string }>(
    `SELECT "ruleCode", to_char("shownOn", 'YYYY-MM-DD') AS "shownOn"
     FROM "advice_log" WHERE "userId" = $1`,
    [user.id],
  )
  const days = [-3, -2, -1, 0]

  return rows
    .map(({ ruleCode, shownOn }) => ({
      ruleCode,
      day: days.find((day) => qaDate(day) === shownOn) ?? NaN,
    }))
    .sort(
      (a, b) =>
        a.day - b.day ||
        priority.indexOf(a.ruleCode) - priority.indexOf(b.ruleCode),
    )
    .map(({ day, ruleCode }) => `${day}:${ruleCode}`)
}

/** Buka Beranda; mengembalikan jawaban `GET /advice`, supaya "tidak ada kartu" bermakna. */
async function openHome(page: Page) {
  const advice = page.waitForResponse(
    (response) =>
      response.url() === `${API_URL}/advice` &&
      response.request().method() === 'GET',
  )

  await page.goto('/')

  const response = await advice

  expect(response.status()).toBe(200)
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Halo')

  return ((await response.json()) as { data: AdviceDto[] }).data
}

async function userWithEnvelope(
  request: Parameters<typeof registerFlowUser>[0],
  allocation: number,
) {
  const user = await registerFlowUser(request, 'saran')

  await setBudget(request, user, {
    income: 4_000_000,
    fixedItems: [
      { name: 'Kos', amount: 1_000_000, categoryId: null, dueDay: null },
    ],
  })
  await apiData(
    request,
    user,
    'PUT',
    `/budgets/current/allocations/${user.category('Makan').id}`,
    { amount: allocation },
  )

  return user
}

/** Pengguna dengan satu saran R05 hari ini, dibuat worker. */
async function userWithAdvice(
  request: Parameters<typeof registerFlowUser>[0],
  worker: { run: () => Promise<boolean> },
) {
  const user = await userWithEnvelope(request, 200_000)

  await pushTransactions(request, user, [expense(user, 'Makan', 200_000)])
  expect(await worker.run()).toBe(true)

  const [advice, ...rest] = await apiData<AdviceDto[]>(
    request,
    user,
    'GET',
    '/advice',
  )

  expect(advice).toMatchObject({ ruleCode: 'R05', feedback: null })
  expect(rest).toEqual([])

  return { user, advice }
}

test('langkah 1: Beranda menampilkan batas hari ini, target utama, dan lima transaksi terakhir', async ({
  page,
  request,
}) => {
  const user = await registerFlowUser(request, 'saran')

  await setBudget(request, user, {
    income: 4_500_000,
    fixedItems: [
      { name: 'Kos', amount: 1_000_000, categoryId: null, dueDay: null },
    ],
  })
  await apiData<GoalDto>(request, user, 'POST', '/goals', {
    type: 'savings',
    name: 'Dana darurat',
    targetAmount: 5_000_000,
    savedAmount: 1_000_000,
    deadline: qaDate(400),
    isPrimary: true,
  })
  // Tabungan terkunci periode ini dibuat tetap (rumusnya bergantung bulan).
  await sql(
    `UPDATE "budgets" SET "savingsTarget" = 500000 WHERE "userId" = $1`,
    [user.id],
  )
  await pushTransactions(
    request,
    user,
    [1, 2, 3, 4, 5, 6].map((n) =>
      expense(user, 'Makan', 50_000, n - 7, `Belanja ${n}`),
    ),
  )

  await signInViaUi(page, user)
  await expect(page).toHaveURL(`${WEB_URL}/`)

  // (3.000.000 − 6 × 50.000) / 20 hari.
  await expect(dailyLimit(page)).toHaveText('135.000')
  await expect(page.getByTestId('spent-today-value')).toHaveText('Rp 0')
  expect(
    await apiData<DailyLimitDto>(request, user, 'GET', '/daily-limit'),
  ).toMatchObject({ limit: 135_000, spentToday: 0, spentBeforeToday: 300_000 })

  const goal = page.getByRole('region', { name: 'Target utama' })

  await expect(goal).toContainText('Dana darurat')
  await expect(goal).toContainText('20%')
  await expect(goal).toContainText('Rp 1.000.000 dari Rp 5.000.000')

  const recent = page
    .getByRole('region', { name: 'Transaksi terakhir' })
    .getByRole('listitem')

  await expect(recent).toHaveCount(5)
  await expect(recent).toContainText([
    'Belanja 6',
    'Belanja 5',
    'Belanja 4',
    'Belanja 3',
    'Belanja 2',
  ])
})

test('langkah 2 dan 4: jatah habis → saran muncul setelah worker, umpan balik tersimpan dan bisa diubah', async ({
  page,
  request,
  worker,
}) => {
  const user = await userWithEnvelope(request, 200_000)

  await worker.run()
  await signInViaUi(page, user)
  expect(await openHome(page)).toEqual([])
  await expect(dailyLimit(page)).toHaveText('150.000')
  await expect(adviceCard(page)).toBeHidden()

  await recordExpense(page, user, { amount: 200_000, category: 'Makan' })
  await expect(page.getByTestId('spent-today-value')).toHaveText('Rp 200.000')
  await expect(adviceCard(page)).toBeHidden()

  await worker.run()
  await openHome(page)
  await expect(adviceMessages(page)).toHaveText([ENVELOPE_EMPTY])

  const useful = adviceCard(page).getByRole('button', {
    name: 'Berguna',
    exact: true,
  })
  const useless = adviceCard(page).getByRole('button', {
    name: 'Tidak berguna',
  })

  await useful.click()
  await expect(useful).toHaveAttribute('aria-pressed', 'true')
  await expect(useless).toHaveAttribute('aria-pressed', 'false')
  await expect(adviceCard(page).getByRole('status')).toContainText('tersimpan')

  await openHome(page)
  await expect(useful).toHaveAttribute('aria-pressed', 'true')

  await useless.click()
  await expect(useless).toHaveAttribute('aria-pressed', 'true')
  await expect(useful).toHaveAttribute('aria-pressed', 'false')

  await openHome(page)
  await expect(useless).toHaveAttribute('aria-pressed', 'true')
  await expect(useful).toHaveAttribute('aria-pressed', 'false')
})

test('langkah 3: pesan saran jatah habis memuat angka rupiah konkret', async ({
  page,
  request,
  worker,
}) => {
  const { user } = await userWithAdvice(request, worker)

  await signInViaUi(page, user)
  await expect(adviceCard(page)).toContainText('Amplop Makan sudah habis')
  await expect(adviceCard(page)).toContainText(/Rp\s?\d/)
})

test('langkah 5: keesokan harinya saran kemarin tidak tampil dan aturan yang sama tidak berulang', async ({
  page,
  request,
  worker,
}) => {
  const user = await userWithEnvelope(request, 200_000)

  await pushTransactions(request, user, [expense(user, 'Makan', 200_000, -1)])
  await worker.run(qaInstant(-1, '18:05'))
  // R02 ikut lahir hanya bila sisa ≥ setengah batas; di sini batas terlewati.
  expect(await adviceLog(user)).toEqual(['-1:R05'])

  await signInViaUi(page, user)
  expect(await openHome(page)).toEqual([])
  await expect(adviceCard(page)).toBeHidden()

  await worker.run()
  expect(await openHome(page)).toEqual([])
  await expect(dailyLimit(page)).toHaveText('140.000')
  await expect(adviceCard(page)).toBeHidden()
  expect(await adviceLog(user)).toEqual(['-1:R05'])
})

test('langkah 5: aturan yang sama baru muncul lagi pada hari ke-3', async ({
  page,
  request,
  worker,
}) => {
  const user = await userWithEnvelope(request, 200_000)

  await pushTransactions(request, user, [expense(user, 'Makan', 200_000, -3)])
  await worker.run(qaInstant(-3, '09:00'))
  await worker.run(qaInstant(-2, '09:00'))
  await worker.run(qaInstant(-1, '09:00'))
  expect(await adviceLog(user)).toEqual(['-3:R05'])

  await worker.run()
  expect(await adviceLog(user)).toEqual(['-3:R05', '0:R05'])

  await signInViaUi(page, user)
  await expect(adviceMessages(page)).toHaveText([ENVELOPE_EMPTY])
})

test('langkah 5: Beranda yang tetap terbuka melewati tengah malam melepas saran kemarin', async ({
  page,
  request,
  worker,
}) => {
  const { user } = await userWithAdvice(request, worker)

  // Hanya jam peramban yang dimajukan; server tetap di hari ini.
  await page.clock.install()
  await signInViaUi(page, user)
  await expect(adviceMessages(page)).toHaveText([ENVELOPE_EMPTY])

  await page.clock.fastForward('12:00:00')
  await expect(page.getByRole('heading', { name: /Kemarin,/ })).toBeVisible()
  await expect(adviceCard(page)).toBeHidden()
})

test('gagal: pemasukan belum diisi → tidak ada kartu saran dan tidak ada error', async ({
  page,
  request,
  worker,
}) => {
  const pageErrors: Error[] = []
  const user = await registerFlowUser(request, 'saran')

  page.on('pageerror', (error) => pageErrors.push(error))
  await setBudget(request, user, { fixedItems: [] })
  await pushTransactions(request, user, [expense(user, 'Makan', 500_000)])
  await worker.run()

  await signInViaUi(page, user)
  expect(await openHome(page)).toEqual([])

  await expect(
    page.getByRole('heading', {
      name: 'Isi pemasukan untuk melihat batas harian',
    }),
  ).toBeVisible()
  await expect(
    page.getByRole('region', { name: 'Transaksi terakhir' }),
  ).toContainText('Rp 500.000')
  await expect(adviceCard(page)).toBeHidden()
  await expect(page.getByRole('main').getByRole('alert')).toHaveCount(0)
  expect(pageErrors).toEqual([])
  expect(await adviceLog(user)).toEqual([])
})

test('gagal: tidak ada aturan yang terpenuhi → kartu saran tidak tampil', async ({
  page,
  request,
  worker,
}) => {
  const user = await userWithEnvelope(request, 200_000)

  await pushTransactions(request, user, [expense(user, 'Makan', 100_000)])
  await worker.run()
  await signInViaUi(page, user)
  expect(await openHome(page)).toEqual([])

  await expect(page.getByTestId('spent-today-value')).toHaveText('Rp 100.000')
  await expect(adviceCard(page)).toBeHidden()
  expect(await adviceLog(user)).toEqual([])
})

test('gagal: tiga aturan terpenuhi pada hari yang sama → hanya R05 dan R03 yang tampil', async ({
  page,
  request,
  worker,
}) => {
  const user = await registerFlowUser(request, 'saran')

  await setBudget(request, user, {
    income: 4_000_000,
    fixedItems: [
      {
        name: 'Kos',
        amount: 1_000_000,
        categoryId: null,
        dueDay: Number(qaDate(2).slice(8)),
      },
    ],
  })
  await apiData(
    request,
    user,
    'PUT',
    `/budgets/current/allocations/${user.category('Makan').id}`,
    { amount: 1_000_000 },
  )
  await pushTransactions(request, user, [expense(user, 'Makan', 1_500_000, -1)])
  await worker.run()

  await signInViaUi(page, user)
  // Proyeksi 1.500.000 / 11 × 30 = 4.090.909,09 → kurang 1.090.910, per 20 hari.
  await expect(adviceMessages(page)).toHaveText([
    envelopeEmpty(1_500_000, 1_000_000),
    'Dengan laju sekarang tabungan kurang Rp 1.090.910. Kurangi Rp 54.546 per hari.',
  ])

  // R04 memang terpenuhi: besok ia mendapat giliran.
  await worker.run(qaInstant(1, '09:00'))

  const [bill] = await sql<{ message: string }>(
    `SELECT "message" FROM "advice_log"
     WHERE "userId" = $1 AND "ruleCode" = 'R04'`,
    [user.id],
  )

  expect(bill.message).toBe(
    'Siapkan Rp 1.000.000 untuk tagihan 5 hari ke depan.',
  )
})

test('prioritas R05, R01, R03, R04, R02 saat kelima aturan terpenuhi, dua per hari', async ({
  page,
  request,
  worker,
}) => {
  const user = await registerFlowUser(request, 'saran')

  await setBudget(request, user, {
    income: 4_000_000,
    fixedItems: [
      {
        name: 'Kos',
        amount: 1_000_000,
        categoryId: null,
        dueDay: Number(qaDate(1).slice(8)),
      },
    ],
  })
  await setTrackingStart(user, -5)
  await apiData(
    request,
    user,
    'PUT',
    `/budgets/current/allocations/${user.category('Makan').id}`,
    { amount: 1_000_000 },
  )
  await pushTransactions(request, user, [
    expense(user, 'Makan', 100_000, -12),
    expense(user, 'Makan', 500_000, -5),
    expense(user, 'Makan', 500_000, -4),
    expense(user, 'Makan', 500_000, -3),
  ])

  await worker.run(qaInstant(-2, '18:05'))
  await worker.run(qaInstant(-1, '18:05'))
  await worker.run(qaInstant(0, '18:05'))

  expect(await adviceLog(user)).toEqual([
    '-2:R05',
    '-2:R01',
    '-1:R03',
    '-1:R04',
    '0:R02',
  ])

  const [r01] = await sql<{ message: string }>(
    `SELECT "message" FROM "advice_log"
     WHERE "userId" = $1 AND "ruleCode" = 'R01'`,
    [user.id],
  )

  expect(r01.message).toBe(
    'Pengeluaran Makan naik 1400% minggu ini. Batasi sekitar Rp 100.000 sampai akhir pekan.',
  )

  await signInViaUi(page, user)
  // (3.000.000 − 1.500.000) / 20 hari.
  await expect(adviceMessages(page)).toHaveText([
    'Sisa Rp 75.000 hari ini bisa ditabung atau dibawa ke besok.',
  ])
})

test('gagal: saran gagal dimuat → bagian lain Beranda tetap berfungsi', async ({
  page,
  request,
  worker,
}) => {
  const { user } = await userWithAdvice(request, worker)
  let failed = 0

  await page.route(`${API_URL}/advice`, async (route) => {
    failed += 1
    await route.fulfill({
      status: 500,
      headers: { 'Access-Control-Allow-Origin': WEB_URL },
      json: { type: 'server_error', errors: [] },
    })
  })
  await signInViaUi(page, user)

  await expect(dailyLimit(page)).toHaveText('150.000')
  await expect(page.getByTestId('spent-today-value')).toHaveText('Rp 200.000')
  await expect.poll(() => failed).toBeGreaterThan(0)
  await expect(adviceCard(page)).toBeHidden()
  await expect(page.getByRole('main').getByRole('alert')).toHaveCount(0)

  await recordExpense(page, user, { amount: 25_000, category: 'Transport' })
  await expect(page.getByTestId('spent-today-value')).toHaveText('Rp 225.000')
  await expect(adviceCard(page)).toBeHidden()
})

test('gagal: offline → Beranda tetap tampil dan bisa mencatat', async ({
  context,
  page,
  request,
  worker,
}) => {
  const { user } = await userWithAdvice(request, worker)

  await signInViaUi(page, user)
  await expect(adviceMessages(page)).toHaveText([ENVELOPE_EMPTY])
  await expect(page.getByTestId('spent-today-value')).toHaveText('Rp 200.000')
  await page.evaluate(async () => void (await navigator.serviceWorker.ready))

  await context.setOffline(true)
  await page.reload()

  await expect(page.getByText('Sedang offline.')).toBeVisible()
  await expect(dailyLimit(page)).toHaveText('150.000')
  await expect(adviceCard(page)).toBeHidden()

  await recordExpense(page, user, {
    amount: 25_000,
    category: 'Transport',
    synced: false,
  })
  await expect(page.getByTestId('spent-today-value')).toHaveText('Rp 225.000')
  await expect(page.getByTestId('sync-indicator')).toHaveText(
    '1 belum tersinkron',
  )

  await context.setOffline(false)
  await expect(page.getByTestId('sync-indicator')).toBeHidden()
  await expect(adviceMessages(page)).toHaveText([ENVELOPE_EMPTY])
})

test('gagal: umpan balik gagal terkirim → pesan error, pilihan tidak tampak tersimpan', async ({
  page,
  request,
  worker,
}) => {
  const { user, advice } = await userWithAdvice(request, worker)
  const feedbackUrl = `${API_URL}/advice/${advice.id}/feedback`

  await signInViaUi(page, user)
  await page.route(feedbackUrl, (route) => route.abort('connectionfailed'))

  const useful = adviceCard(page).getByRole('button', {
    name: 'Berguna',
    exact: true,
  })

  await useful.click()
  await expect(adviceCard(page).getByRole('alert')).toContainText(
    'Pilihanmu belum tersimpan.',
  )
  await expect(useful).toHaveAttribute('aria-pressed', 'false')
  await expect(useful).toBeEnabled()

  await openHome(page)
  await expect(useful).toHaveAttribute('aria-pressed', 'false')

  await page.unroute(feedbackUrl)
  await useful.click()
  await expect(useful).toHaveAttribute('aria-pressed', 'true')
  await expect(adviceCard(page).getByRole('alert')).toHaveCount(0)
})

test('gagal: umpan balik untuk saran akun lain → 404 dan tidak berubah; tanpa login → 401', async ({
  request,
  worker,
}) => {
  const { user: owner, advice } = await userWithAdvice(request, worker)
  const stranger = await registerFlowUser(request, 'saran')
  const path = `/advice/${advice.id}/feedback`
  const body = { feedback: 'helpful' }

  expect((await callApi(request, stranger, 'POST', path, body)).status()).toBe(
    404,
  )
  expect((await callApi(request, null, 'POST', path, body)).status()).toBe(401)
  expect((await callApi(request, null, 'GET', '/advice')).status()).toBe(401)
  expect(
    await apiData<AdviceDto[]>(request, owner, 'GET', '/advice'),
  ).toMatchObject([{ id: advice.id, feedback: null }])
})
