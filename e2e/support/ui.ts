import type { Page } from '@playwright/test'

import type { TestUser } from './api.ts'

/**
 * Masuk lewat layar `/sign-in` dengan email, lalu tunggu sampai layar
 * berpindah. Tujuan akhir (Beranda atau onboarding) diperiksa pemanggil.
 */
export async function signInViaUi(
  page: Page,
  user: Pick<TestUser, 'email' | 'password'>,
) {
  await page.goto('/sign-in')
  await page.getByTestId('identifier-input').fill(user.email)
  await page.getByTestId('password-input').fill(user.password)
  await page.getByTestId('submit-button').click()
  await page.waitForURL((url) => url.pathname !== '/sign-in')
}
