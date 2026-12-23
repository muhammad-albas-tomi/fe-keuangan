import { readFile } from 'node:fs/promises'

import type { Download, Page } from '@playwright/test'

import type { BudgetDto } from '#/types/api/budget'
import type { MonthlyReportDto, ReportPeriodDto } from '#/types/api/report'

import { createAccount, pushTransactions } from './support/api.ts'
import type { TransactionDraft } from './support/api.ts'
import { qaDate, qaIso } from './support/clock.ts'
import { sql } from './support/db.ts'
import { API_URL, WEB_URL } from './support/env.ts'
import {
  PERIOD_END_DAY,
  PERIOD_START_DAY,
  apiData,
  callApi,
  expense,
  registerFlowUser,
  setBudget,
  setTrackingStart,
} from './support/scenario.ts'
import type { FlowUser } from './support/scenario.ts'
import { expect, test } from './support/test.ts'
import { rupiah, signInViaUi } from './support/ui.ts'

// docs/flows/laporan-ekspor.md. Periode lalu: 30 hari tepat sebelum periode
// berjalan. Pemasukan pertama kali diisi 20 hari lalu (tengah periode lalu).
const PREVIOUS_START_DAY = PERIOD_START_DAY - 30
const PREVIOUS_END_DAY = PERIOD_START_DAY - 1
const CSV_HEADER =
  'tanggal,waktu,jenis,sumber,akun,akun_tujuan,kategori,nominal,catatan,id'
const CSV_URL = new RegExp(`^${API_URL}/exports/transactions\\.csv`)

type Request = Parameters<typeof registerFlowUser>[0]

const card = (page: Page, name: string) => page.getByRole('region', { name })

/** Nilai baris `istilah` di kartu Ringkasan. */
const summaryValue = (page: Page, term: string) =>
  card(page, 'Ringkasan')
    .locator('dl > div')
    .filter({ has: page.getByText(term, { exact: true }) })
    .locator('dd')

const periodSelect = (page: Page) => page.getByLabel('Periode', { exact: true })

const csvButton = (page: Page) =>
  page.getByRole('button', { name: 'Unduh CSV' })

const filename = (fromDay: number, toDay: number) =>
  `transaksi-${qaDate(fromDay)}-${qaDate(toDay)}.csv`

async function expectDays(
  page: Page,
  green: number,
  yellow: number,
  red: number,
) {
  const days = card(page, 'Status harian')

  await expect(days).toContainText(
    `Dari ${green + yellow + red} hari yang tercatat`,
  )
  await expect(days.getByRole('listitem')).toHaveText([
    new RegExp(`^Hijau · Aman\\s*${green} hari$`),
    new RegExp(`^Kuning · Waspada\\s*${yellow} hari$`),
    new RegExp(`^Merah · Melewati batas\\s*${red} hari$`),
  ])
}

/** Parser CSV RFC 4180 kecil: sel berkutip, kutip ganda, koma dan baris baru di dalam sel. */
function parseCsv(text: string) {
  const rows: string[][] = [['']]
  let quoted = false

  for (let i = 0; i < text.length; i++) {
    const row = rows[rows.length - 1]
    const char = text[i]

    if (quoted) {
      if (char !== '"') row[row.length - 1] += char
      else if (text[i + 1] === '"') row[row.length - 1] += text[++i]
      else quoted = false
    } else if (char === '"') quoted = true
    else if (char === ',') row.push('')
    else if (char === '\r' && text[i + 1] === '\n') {
      rows.push([''])
      i++
    } else row[row.length - 1] += char
  }

  // Berkas diakhiri CRLF: baris terakhir selalu kosong.
  expect(rows.pop()).toEqual([''])

  return rows
}

async function readCsv(download: Download) {
  const bytes = await readFile(await download.path())

  // BOM UTF-8: tanpa ini Excel salah membaca huruf non-ASCII.
  expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf])

  return bytes.subarray(3).toString('utf8')
}

async function downloadCsv(page: Page) {
  const event = page.waitForEvent('download')

  await csvButton(page).click()

  const download = await event

  return {
    name: download.suggestedFilename(),
    text: await readCsv(download),
  }
}

/**
 * Dua periode dengan angka yang dihitung tangan.
 *
 * Periode lalu: 5.000.000 − 1.400.000 − 600.000 = 3.000.000 dana fleksibel.
 * - Makan 900.000 (H-30) + 400.000 (H-18, batas 262.500 → merah)
 * - Transport 300.000 (H-15, batas 340.000, ≥ 80% → kuning)
 * - Hiburan 100.000 (H-11, batas 1.400.000 → hijau), kategorinya lalu diarsip
 * - Sewa 1.400.000 (H-25, tagihan tetap); pemasukan, transfer, penyesuaian
 *
 * Periode berjalan: 6.000.000 − 1.500.000 − 600.000 = 3.900.000.
 * - Makan 1.000.000 (H-9, batas 134.482 → merah), Transport 100.000 (H-5,
 *   batas 116.000 → kuning), Makan 50.000 hari ini
 */
async function seedTwoPeriods(request: Request) {
  const user = await registerFlowUser(request, 'laporan')
  const savings = await createAccount(request, user, {
    name: 'Tabungan "BCA", utama',
    type: 'bank',
    icon: 'bank',
  })

  await setBudget(request, user, {
    income: 6_000_000,
    fixedItems: [
      { name: 'Kos', amount: 1_500_000, categoryId: null, dueDay: null },
    ],
  })
  await apiData(request, user, 'POST', '/goals', {
    type: 'savings',
    name: 'Dana darurat',
    targetAmount: 6_000_000,
    deadline: qaDate(400),
    isPrimary: true,
  })
  await sql(
    `UPDATE "budgets" SET "savingsTarget" = 600000 WHERE "userId" = $1`,
    [user.id],
  )
  await apiData<BudgetDto>(
    request,
    user,
    'PUT',
    `/budgets/current/allocations/${user.category('Makan').id}`,
    { amount: 2_000_000 },
  )

  // Periode lampau tidak bisa dibuat lewat API.
  await sql(
    `WITH budget AS (
       INSERT INTO "budgets"
         ("userId", "periodStart", "periodEnd", "income", "fixedTotal", "savingsTarget")
       VALUES ($1, $2, $3, 5000000, 1400000, 600000)
       RETURNING "id", "userId"
     ), item AS (
       INSERT INTO "budget_fixed_items" ("userId", "budgetId", "name", "amount")
       SELECT "userId", "id", 'Kos', 1400000 FROM budget
     )
     INSERT INTO "category_allocations" ("userId", "budgetId", "categoryId", "amount")
     SELECT "userId", "id", $4::uuid, 1500000 FROM budget
     UNION ALL
     SELECT "userId", "id", $5::uuid, 250000 FROM budget`,
    [
      user.id,
      qaDate(PREVIOUS_START_DAY),
      qaDate(PREVIOUS_END_DAY),
      user.category('Makan').id,
      user.category('Transport').id,
    ],
  )
  await setTrackingStart(user, -20)

  const other = (
    type: 'income' | 'transfer' | 'expense',
    amount: number,
    day: number,
    extra: Partial<TransactionDraft> = {},
  ): TransactionDraft => ({
    type,
    amount,
    accountId: user.account.id,
    occurredOn: qaDate(day),
    occurredAt: qaIso(day, '08:00'),
    ...extra,
  })

  const previous: TransactionDraft[] = [
    other('income', 5_000_000, PREVIOUS_START_DAY, { note: 'Gaji' }),
    expense(user, 'Makan', 900_000, -30, 'Beli "kopi", susu'),
    expense(user, 'Sewa', 1_400_000, -25),
    expense(user, 'Makan', 400_000, -18, 'Traktir café'),
    expense(user, 'Transport', 300_000, -15),
    other('transfer', 250_000, -14, { toAccountId: savings.id }),
    other('expense', 77_000, -13, { source: 'adjustment' }),
    expense(user, 'Hiburan', 100_000, PREVIOUS_END_DAY),
  ]
  const current: TransactionDraft[] = [
    expense(user, 'Makan', 1_000_000, -9),
    expense(user, 'Transport', 100_000, -5),
    expense(user, 'Makan', 50_000, 0),
  ]

  await pushTransactions(request, user, [...previous, ...current])
  await apiData(
    request,
    user,
    'PATCH',
    `/categories/${user.category('Hiburan').id}`,
    { archived: true },
  )

  return { user, savings, previous, current }
}

async function expectCurrentPeriod(page: Page) {
  await expect(periodSelect(page)).toHaveValue(qaDate(PERIOD_START_DAY))
  await expect(card(page, 'Ringkasan')).toContainText('Berjalan')
  await expect(card(page, 'Ringkasan')).toContainText('angkanya sementara')
  await expect(summaryValue(page, 'Pemasukan')).toHaveText('Rp 6.000.000')
  await expect(summaryValue(page, 'Tagihan tetap')).toHaveText('Rp 1.500.000')
  await expect(summaryValue(page, 'Target tabungan')).toHaveText('Rp 600.000')
  await expect(summaryValue(page, 'Dana fleksibel')).toHaveText('Rp 3.900.000')
  await expect(summaryValue(page, 'Belanja fleksibel')).toHaveText(
    'Rp 1.150.000',
  )
  await expect(summaryValue(page, 'Sisa sampai hari ini')).toHaveText(
    'Rp 2.750.000',
  )
  await expect(page.getByTestId('savings-achieved')).toHaveText(
    'Tercapai Rp 600.000 dari target Rp 600.000 (100%), sementara',
  )
}

test('langkah 1–5: laporan terbaru, ringkasan, kategori, status hari, dan ganti periode', async ({
  page,
  request,
  worker,
}) => {
  const { user } = await seedTwoPeriods(request)

  await worker.run()
  await signInViaUi(page, user)

  // Langkah 1: dari Beranda, lalu dari Profil.
  await page
    .getByRole('main')
    .getByRole('link', { name: /^Laporan/ })
    .click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Laporan')
  await expectCurrentPeriod(page)

  await page.getByRole('link', { name: 'Profil' }).click()
  await page
    .getByRole('navigation', { name: 'Kelola data' })
    .getByRole('link', { name: /^Laporan/ })
    .click()
  await expect(page).toHaveURL(`${WEB_URL}/reports`)
  await expectCurrentPeriod(page)

  // Langkah 3 dan 4, periode berjalan: hari ini (Rp 50.000) belum dihitung.
  const categories = card(page, 'Belanja per kategori').getByRole('listitem')

  await expect(categories).toHaveCount(2)
  await expect(categories.nth(0)).toContainText('Makan')
  await expect(categories.nth(0)).toContainText('Rp 1.050.000')
  await expect(categories.nth(0)).toContainText('Jatah Rp 2.000.000')
  await expect(categories.nth(1)).toContainText('Transport')
  await expect(categories.nth(1)).toContainText('Rp 100.000')
  await expect(categories.nth(1)).not.toContainText('Jatah')
  await expectDays(page, 8, 1, 1)
  await expect(card(page, 'Status harian')).toContainText(
    'hari ini belum dihitung',
  )

  // Langkah 5: semua angka berganti ke periode lalu.
  await expect(periodSelect(page).locator('option')).toHaveCount(2)
  await periodSelect(page).selectOption(qaDate(PREVIOUS_START_DAY))

  const summary = card(page, 'Ringkasan')

  await expect(summary).toContainText('Selesai')
  await expect(summary).not.toContainText('sementara')
  await expect(summaryValue(page, 'Pemasukan')).toHaveText('Rp 5.000.000')
  await expect(summaryValue(page, 'Tagihan tetap')).toHaveText('Rp 1.400.000')
  await expect(summaryValue(page, 'Target tabungan')).toHaveText('Rp 600.000')
  await expect(summaryValue(page, 'Dana fleksibel')).toHaveText('Rp 3.000.000')
  await expect(summaryValue(page, 'Belanja fleksibel')).toHaveText(
    'Rp 1.700.000',
  )
  await expect(summaryValue(page, 'Sisa dana fleksibel')).toHaveText(
    'Rp 1.300.000',
  )
  await expect(page.getByTestId('savings-achieved')).toHaveText(
    'Tercapai Rp 600.000 dari target Rp 600.000 (100%)',
  )

  // Urut dari belanja terbesar; penyesuaian saldo tidak dihitung, kategori
  // diarsip (Hiburan) tetap muncul.
  await expect(categories).toHaveCount(4)
  await expect(categories.nth(0)).toContainText(/Sewa · Tetap.*Rp\s1\.400\.000/)
  await expect(categories.nth(1)).toContainText(
    /Makan · Fleksibel.*Rp\s1\.300\.000.*Jatah Rp\s1\.500\.000/,
  )
  await expect(categories.nth(2)).toContainText(
    /Transport · Fleksibel.*Rp\s300\.000.*Jatah Rp\s250\.000.*Lewat jatah Rp\s50\.000/,
  )
  await expect(categories.nth(3)).toContainText(
    /Hiburan · Fleksibel.*Rp\s100\.000/,
  )

  // 10 hari sejak pemasukan pertama diisi, bukan 30 hari periode.
  await expectDays(page, 8, 1, 1)

  // Muat ulang mempertahankan periode, lalu kembali ke periode berjalan.
  await page.reload()
  await expect(periodSelect(page)).toHaveValue(qaDate(PREVIOUS_START_DAY))
  await periodSelect(page).selectOption(qaDate(PERIOD_START_DAY))
  await expectCurrentPeriod(page)
})

test('langkah 6: CSV periode terunduh dan isinya sama dengan riwayat', async ({
  page,
  request,
}) => {
  const { user, savings, previous } = await seedTwoPeriods(request)

  await signInViaUi(page, user)
  await page.goto(`/reports?periode=${qaDate(PREVIOUS_START_DAY)}`)
  await expect(card(page, 'Ringkasan')).toContainText('Selesai')

  const { name, text } = await downloadCsv(page)

  expect(name).toBe(filename(PREVIOUS_START_DAY, PREVIOUS_END_DAY))
  await expect(card(page, 'Unduh transaksi').getByRole('status')).toContainText(
    name,
  )

  const [header, ...rows] = parseCsv(text)
  const types = {
    expense: 'pengeluaran',
    income: 'pemasukan',
    transfer: 'transfer',
  }
  const categoryNames = new Map(
    ['Makan', 'Sewa', 'Transport', 'Hiburan'].map((category) => [
      user.category(category).id,
      category,
    ]),
  )

  expect(header.join(',')).toBe(CSV_HEADER)
  // `previous` sudah urut tanggal; `id` dibuat pembantu, jadi hanya bentuknya.
  expect(rows).toEqual(
    previous.map((draft) => [
      draft.occurredOn,
      // Server menulis milidetik.
      draft.occurredAt?.replace(':00:00', ':00:00.000'),
      types[draft.type],
      draft.source === 'adjustment' ? 'penyesuaian' : 'manual',
      user.account.name,
      draft.toAccountId ? savings.name : '',
      draft.categoryId ? categoryNames.get(draft.categoryId) : '',
      String(draft.amount),
      draft.note ?? '',
      expect.stringMatching(/^[0-9a-f-]{36}$/),
    ]),
  )

  // Bandingkan dengan layar Riwayat, per hari.
  await page.getByRole('link', { name: 'Riwayat' }).click()

  const formatDay = new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })

  for (const row of rows) {
    const day = formatDay.format(new Date(`${row[0]}T00:00:00Z`))
    const item = page
      .locator('section')
      .filter({
        has: page.getByRole('heading', { name: new RegExp(`, ${day}$`) }),
      })
      .getByRole('listitem')

    await expect(item).toHaveCount(1)
    await expect(item).toContainText(rupiah(Number(row[7])))
    if (row[6]) await expect(item).toContainText(row[6])
    if (row[8]) await expect(item).toContainText(row[8])
  }

  // Seluruh riwayat = periode lalu + tiga transaksi periode berjalan.
  await expect(page.getByRole('main').getByRole('listitem')).toHaveCount(
    rows.length + 3,
  )
})

async function userWithIncome(request: Request): Promise<FlowUser> {
  const user = await registerFlowUser(request, 'laporan')

  await setBudget(request, user, { income: 3_000_000 })

  return user
}

test('gagal: catatan berawalan = + - @ ditulis sebagai teks di CSV', async ({
  page,
  request,
}) => {
  const user = await userWithIncome(request)
  const notes = ['=1+1', '+62812', '-5 ribu', '@budi', 'biasa = aman']

  await pushTransactions(
    request,
    user,
    notes.map((note, i) => expense(user, 'Makan', 10_000 + i, i - 5, note)),
  )
  await signInViaUi(page, user)
  await page.goto('/reports')

  const { text } = await downloadCsv(page)

  expect(
    parseCsv(text)
      .slice(1)
      .map((row) => row[8]),
  ).toEqual(["'=1+1", "'+62812", "'-5 ribu", "'@budi", 'biasa = aman'])
})

test('gagal: transaksi yang dihapus tidak ada di laporan maupun CSV', async ({
  page,
  request,
}) => {
  const user = await userWithIncome(request)

  await pushTransactions(request, user, [
    expense(user, 'Makan', 40_000, -2, 'Disimpan'),
    expense(user, 'Transport', 70_000, -1, 'Dihapus'),
  ])
  await signInViaUi(page, user)
  await page.goto('/reports')
  await expect(summaryValue(page, 'Belanja fleksibel')).toHaveText('Rp 110.000')

  await page.getByRole('link', { name: 'Riwayat' }).click()
  await page.getByRole('button', { name: /Dihapus/ }).click()
  await page.getByRole('button', { name: 'Hapus transaksi' }).click()
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Hapus', exact: true })
    .click()
  await expect(page.getByRole('button', { name: /Dihapus/ })).toBeHidden()
  await expect
    .poll(async () => {
      const [row] = await sql<{ n: number }>(
        `SELECT count(*)::int AS n FROM "transactions"
         WHERE "userId" = $1 AND "deletedAt" IS NOT NULL`,
        [user.id],
      )

      return row.n
    })
    .toBe(1)

  await page.goto('/reports')
  await expect(summaryValue(page, 'Belanja fleksibel')).toHaveText('Rp 40.000')
  await expect(card(page, 'Belanja per kategori')).toContainText('Makan')
  await expect(card(page, 'Belanja per kategori')).not.toContainText(
    'Transport',
  )

  const { text } = await downloadCsv(page)

  expect(
    parseCsv(text)
      .slice(1)
      .map((row) => row[8]),
  ).toEqual(['Disimpan'])
})

test('gagal: belum ada anggaran ber-pemasukan → ajakan mengisi pemasukan', async ({
  page,
  request,
}) => {
  const user = await registerFlowUser(request, 'laporan')

  await setBudget(request, user, { fixedItems: [] })
  await signInViaUi(page, user)
  await page.goto('/reports')

  await expect(
    page.getByRole('heading', { name: 'Belum ada laporan' }),
  ).toBeVisible()
  await expect(page.getByRole('main').getByRole('alert')).toHaveCount(0)
  await expect(csvButton(page)).toBeHidden()

  await page.getByRole('link', { name: 'Isi pemasukan' }).click()
  await expect(page).toHaveURL(`${WEB_URL}/onboarding`)
})

test('gagal: offline → pesan butuh koneksi tanpa angka, unduh nonaktif', async ({
  context,
  page,
  request,
}) => {
  const user = await userWithIncome(request)
  const openReports = () =>
    page
      .getByRole('main')
      .getByRole('link', { name: /^Laporan/ })
      .click()

  await signInViaUi(page, user)
  await expect(page.getByTestId('daily-limit-value')).toBeVisible()
  await page.evaluate(async () => void (await navigator.serviceWorker.ready))
  await context.setOffline(true)
  // Muat ulang: kode layar Laporan datang dari service worker.
  await page.reload()
  await expect(page.getByTestId('daily-limit-value')).toBeVisible()

  await openReports()
  await expect(
    page.getByRole('heading', { name: 'Laporan butuh koneksi internet' }),
  ).toBeVisible()
  await expect(page.getByRole('main')).not.toContainText('Rp')
  await expect(csvButton(page)).toBeHidden()

  // Koneksi kembali → laporan termuat sendiri.
  await context.setOffline(false)
  await expect(summaryValue(page, 'Pemasukan')).toHaveText('Rp 3.000.000')

  // Putus lagi: angka yang sudah dimuat diberi keterangan.
  await context.setOffline(true)
  await expect(
    page.getByRole('main').getByRole('status').first(),
  ).toContainText('belum diperbarui')
  await expect(csvButton(page)).toBeDisabled()
})

test('gagal: rentang tidak valid atau lebih dari 366 hari → pesan error, tidak ada berkas', async ({
  page,
  request,
}) => {
  const user = await userWithIncome(request)
  const status = async (from: string, to: string) => {
    const response = await callApi(
      request,
      user,
      'GET',
      `/exports/transactions.csv?from=${from}&to=${to}`,
    )
    const type = response.headers()['content-type']

    return response.ok()
      ? [response.status(), type]
      : [
          response.status(),
          type,
          (
            (await response.json()) as {
              errors: { code: string; attr: string }[]
            }
          ).errors[0],
        ]
  }
  const json = expect.stringContaining('application/json')

  // 2027-01-01..2028-01-01 = 366 hari; satu hari lagi ditolak.
  expect(await status('2027-01-01', '2028-01-01')).toEqual([
    200,
    'text/csv; charset=utf-8',
  ])
  for (const to of ['2028-01-02', '2026-12-31']) {
    expect(await status('2027-01-01', to)).toEqual([
      400,
      json,
      expect.objectContaining({ code: 'dateRangeInvalid', attr: 'to' }),
    ])
  }
  expect(await status('2027-02-30', '2027-03-01')).toEqual([
    400,
    json,
    expect.objectContaining({ attr: 'from' }),
  ])

  // Layar tidak punya isian rentang: `to` diubah di jalan, server asli menolak.
  let downloads = 0

  page.on('download', () => (downloads += 1))
  await signInViaUi(page, user)
  await page.goto('/reports')

  for (const to of ['2000-01-01', '2100-01-01']) {
    await page.route(CSV_URL, (route) => {
      const url = new URL(route.request().url())

      url.searchParams.set('to', to)

      return route.continue({ url: url.href })
    })
    await csvButton(page).click()
    await expect(
      card(page, 'Unduh transaksi').getByRole('alert'),
    ).toContainText('Berkas belum terunduh. Rentang tanggal tidak valid.')
    await page.unroute(CSV_URL)
  }

  expect(downloads).toBe(0)

  // Setelah gagal, unduhan biasa tetap berhasil.
  expect((await downloadCsv(page)).name).toBe(
    filename(PERIOD_START_DAY, PERIOD_END_DAY),
  )
  await expect(card(page, 'Unduh transaksi').getByRole('alert')).toHaveCount(0)
})

test('gagal: terlalu sering mengunduh (429) → pesan tunggu, tidak ada berkas', async ({
  page,
  request,
}) => {
  const user = await userWithIncome(request)
  let downloads = 0

  page.on('download', () => (downloads += 1))
  await signInViaUi(page, user)
  await page.goto('/reports')
  await page.route(CSV_URL, (route) =>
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
  await csvButton(page).click()
  await expect(card(page, 'Unduh transaksi').getByRole('alert')).toContainText(
    'Terlalu banyak percobaan. Tunggu sebentar lalu coba lagi.',
  )
  expect(downloads).toBe(0)
})

test('gagal: tanpa login atau akun lain → laporan dan CSV tidak terbaca', async ({
  page,
  request,
}) => {
  const owner = await userWithIncome(request)
  const stranger = await userWithIncome(request)

  await pushTransactions(request, owner, [
    expense(owner, 'Makan', 40_000, -1, 'Rahasia'),
  ])

  for (const path of [
    '/reports/periods',
    '/reports/monthly',
    '/exports/transactions.csv',
  ]) {
    expect((await callApi(request, null, 'GET', path)).status()).toBe(401)
  }

  const csv = await callApi(
    request,
    stranger,
    'GET',
    '/exports/transactions.csv',
  )

  expect(await csv.text()).not.toContain('Rahasia')
  expect(
    await apiData<ReportPeriodDto[]>(
      request,
      stranger,
      'GET',
      '/reports/periods',
    ),
  ).toHaveLength(1)
  expect(
    await apiData<MonthlyReportDto>(
      request,
      stranger,
      'GET',
      '/reports/monthly',
    ),
  ).toMatchObject({ flexibleSpent: 0, expenseByCategory: [] })

  await page.goto('/reports')
  await expect(page).toHaveURL(/\/sign-in\?redirect=/)
})
