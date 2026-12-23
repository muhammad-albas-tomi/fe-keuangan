import { expect, test } from '@playwright/test'

import { registerUser, updateBudget } from './support/api.ts'
import { WEB_URL } from './support/env.ts'
import { signInViaUi } from './support/ui.ts'

test('masuk lewat UI membuka Beranda dan service worker terdaftar', async ({
  page,
  request,
}) => {
  const user = await registerUser(request)
  // Tanpa anggaran, Beranda mengalihkan pengguna baru ke onboarding.
  await updateBudget(request, user, { income: 5_000_000 })

  await signInViaUi(page, user)

  await expect(page).toHaveURL(`${WEB_URL}/`)
  await expect(
    page.getByRole('heading', { level: 1, name: `Halo, ${user.name}` }),
  ).toBeVisible()

  const scope = await page.evaluate(
    async () => (await navigator.serviceWorker.ready).scope,
  )
  expect(scope).toBe(`${WEB_URL}/`)
})
