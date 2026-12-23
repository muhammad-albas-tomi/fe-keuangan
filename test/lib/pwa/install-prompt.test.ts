import '../db/structured-clone'
import 'fake-indexeddb/auto'
import { deleteDB } from 'idb'

import { localDateIn, resolveTimeZone } from '#/lib/daily-limit/today'
import { closeDb } from '#/lib/db/database'
import {
  DB_NAME,
  PWA_FIRST_VISIT_KEY,
  PWA_INSTALL_DISMISSED_KEY,
} from '#/lib/db/schema'
import { kvGet, kvSet } from '#/lib/db/stores'
import {
  dismissInstallBanner,
  isInstallBannerDue,
  promptInstall,
} from '#/lib/pwa/install-prompt'

import { fireInstallPrompt } from './fake-install'

const NOW = new Date('2026-12-23T05:00:00.000Z')
const TODAY = localDateIn(resolveTimeZone(undefined), NOW)

describe('lib/pwa/install-prompt', () => {
  afterEach(async () => {
    await closeDb()
    await deleteDB(DB_NAME)
  })

  describe('isInstallBannerDue', () => {
    it('kunjungan pertama: dicatat dan belum ditawarkan', async () => {
      await expect(isInstallBannerDue(NOW)).resolves.toBe(false)
      await expect(kvGet(PWA_FIRST_VISIT_KEY)).resolves.toBe(TODAY)
    })

    it('hari yang sama dengan kunjungan pertama: belum ditawarkan', async () => {
      await kvSet(PWA_FIRST_VISIT_KEY, TODAY)

      await expect(isInstallBannerDue(NOW)).resolves.toBe(false)
    })

    it('hari lokal setelah kunjungan pertama: ditawarkan', async () => {
      await kvSet(PWA_FIRST_VISIT_KEY, '2026-12-01')

      await expect(isInstallBannerDue(NOW)).resolves.toBe(true)
    })

    it('sudah ditutup: tidak ditawarkan lagi', async () => {
      await kvSet(PWA_FIRST_VISIT_KEY, '2026-12-01')
      await dismissInstallBanner()

      await expect(kvGet(PWA_INSTALL_DISMISSED_KEY)).resolves.toBe(true)
      await expect(isInstallBannerDue(NOW)).resolves.toBe(false)
    })
  })

  describe('promptInstall', () => {
    it('tanpa beforeinstallprompt: tidak tersedia', async () => {
      await expect(promptInstall()).resolves.toBe('unavailable')
    })

    it('menahan tawaran bawaan, lalu memakai peristiwa itu sekali', async () => {
      const event = fireInstallPrompt('dismissed')

      expect(event.defaultPrevented).toBe(true)
      await expect(promptInstall()).resolves.toBe('dismissed')
      expect(event.prompt).toHaveBeenCalledTimes(1)
      await expect(promptInstall()).resolves.toBe('unavailable')
    })
  })
})
