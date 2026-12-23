import '../../lib/db/structured-clone'
import 'fake-indexeddb/auto'
import { act, screen, waitFor } from '@testing-library/react'
import { deleteDB } from 'idb'

import { AppShell } from '#/components/layout/app-shell'
import { authStore, defaultInitState } from '#/lib/auth/store'
import { closeDb } from '#/lib/db/database'
import { ensureOwner } from '#/lib/db/owner'
import { DB_NAME, PWA_FIRST_VISIT_KEY } from '#/lib/db/schema'
import { kvGet, kvSet } from '#/lib/db/stores'
import { promptInstall } from '#/lib/pwa/install-prompt'

import { makeSession } from '../../lib/auth/fixtures'
import { fireInstallPrompt } from '../../lib/pwa/fake-install'
import {
  VAPID_KEY,
  installFakePush,
  nextEndpoint,
  uninstallFakePush,
} from '../../lib/pwa/fake-push'
import { renderInRouter } from './router'

jest.mock('#/lib/pwa/persist-storage', () => ({
  requestPersistentStorage: jest.fn().mockResolvedValue('persisted'),
}))
jest.mock('#/lib/notifications/api', () => ({
  registerPushSubscription: jest.fn(),
  unregisterPushSubscription: jest.fn(),
}))

const BANNER = { name: 'Pasang Batas Harian' }

describe('AppShell: notifikasi dan anjuran pasang', () => {
  beforeEach(async () => {
    authStore.setState(defaultInitState)
    await ensureOwner(makeSession('access').user.id)
  })

  afterEach(async () => {
    uninstallFakePush()
    await promptInstall()
    await closeDb()
    await deleteDB(DB_NAME)
  })

  it('sesi siap: langganan peramban milik akun lain dicabut', async () => {
    const browser = installFakePush({
      permission: 'granted',
      existing: { endpoint: nextEndpoint(), key: VAPID_KEY },
    })

    authStore.getState().setSession(makeSession('access'))
    await renderInRouter(AppShell)

    await waitFor(() => expect(browser.subscription).toBeNull())
  })

  it('spanduk pasang tampil di atas konten pada kunjungan berulang, tidak di onboarding', async () => {
    await kvSet(PWA_FIRST_VISIT_KEY, '2000-01-01')
    act(() => {
      fireInstallPrompt('accepted')
    })

    const router = await renderInRouter(AppShell)
    const banner = await screen.findByRole('region', BANNER)

    expect(screen.getByTestId('app-shell')).toContainElement(banner)
    expect(screen.getByRole('main')).not.toContainElement(banner)

    await act(async () => {
      await router.navigate({ to: '/onboarding' })
    })

    expect(screen.queryByRole('region', BANNER)).not.toBeInTheDocument()
    await expect(kvGet(PWA_FIRST_VISIT_KEY)).resolves.toBe('2000-01-01')
  })
})
