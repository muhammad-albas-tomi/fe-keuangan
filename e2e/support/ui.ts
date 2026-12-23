import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'

import type { TestUser } from './api.ts'
import { sql } from './db.ts'

/**
 * Masuk lewat layar `/sign-in` dengan email, lalu tunggu sampai layar
 * berpindah. Tujuan akhir (Beranda atau onboarding) diperiksa pemanggil.
 * Kabar "siap offline" menutupi navigasi bawah 6 detik pada kunjungan pertama;
 * ditutup lewat tombolnya bila menghalangi langkah tes.
 */
export async function signInViaUi(
  page: Page,
  user: Pick<TestUser, 'email' | 'password'>,
) {
  await page.addLocatorHandler(
    page.getByText('Aplikasi siap dipakai saat offline.'),
    () => page.getByRole('button', { name: 'Tutup', exact: true }).click(),
  )
  await page.goto('/sign-in')
  await page.getByTestId('identifier-input').fill(user.email)
  await page.getByTestId('password-input').fill(user.password)
  await page.getByTestId('submit-button').click()
  await page.waitForURL((url) => url.pathname !== '/sign-in')
}

/** `12500` → `Rp 12.500`; spasi tak terputus dinormalkan pencocok teks Playwright. */
export function rupiah(amount: number) {
  return `Rp ${String(amount).replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`
}

/**
 * Catat pengeluaran lewat tombol Catat di Beranda (papan angka → kategori →
 * Simpan), lalu tunggu sampai barisnya ada di server. `synced: false` untuk
 * mencatat saat offline.
 */
export async function recordExpense(
  page: Page,
  user: Pick<TestUser, 'id'>,
  {
    amount,
    category,
    synced = true,
  }: { amount: number; category: string; synced?: boolean },
) {
  const count = async () => {
    const [row] = await sql<{ n: number }>(
      `SELECT count(*)::int AS n FROM "transactions" WHERE "userId" = $1`,
      [user.id],
    )

    return row.n
  }
  const before = synced ? await count() : 0

  await page.getByRole('button', { name: 'Catat transaksi' }).click()

  const sheet = page.getByRole('dialog', { name: 'Catat transaksi' })
  const keypad = sheet.getByRole('group', { name: 'Papan angka' })

  for (const digit of String(amount)) {
    await keypad.getByRole('button', { name: digit, exact: true }).click()
  }

  await sheet
    .getByRole('radiogroup', { name: 'Kategori' })
    .locator('label')
    .filter({ hasText: category })
    .click()
  await sheet.getByRole('button', { name: 'Simpan', exact: true }).click()
  await expect(sheet).toBeHidden()

  if (synced) await expect.poll(count).toBe(before + 1)
}
