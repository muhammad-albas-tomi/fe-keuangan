import { test as base } from '@playwright/test'

import { QA_TIME_ZONE } from './clock.ts'
import { withDatabase } from './db.ts'
import { FlowWorker } from './worker.ts'

/**
 * `test` untuk uji flow. `worker` = worker BE asli (satu proses per pekerja
 * Playwright). Satu tick memproses SEMUA pengguna di DB uji, jadi setiap tes
 * memegang kunci advisory Postgres selama berjalan: tes flow di berkas lain
 * menunggu giliran dan tidak saling menjalankan worker. Waktu tunggu tidak
 * memakan batas waktu tes.
 */
export const test = base.extend<{ flowLock: void }, { worker: FlowWorker }>({
  timezoneId: QA_TIME_ZONE,
  flowLock: [
    // Playwright mewajibkan pola objek walau tidak memakai fixture lain.
    // eslint-disable-next-line no-empty-pattern
    async ({}, use) => {
      await withDatabase(async (client) => {
        await client.query(
          `SELECT pg_advisory_lock(hashtext('batas-harian:e2e-flow'))`,
        )
        await use()
      })
    },
    { auto: true, timeout: 900_000 },
  ],
  worker: [
    // Playwright mewajibkan pola objek walau tidak memakai fixture lain.
    // eslint-disable-next-line no-empty-pattern
    async ({}, use) => {
      const worker = await FlowWorker.start()

      await use(worker)
      await worker.stop()
    },
    { scope: 'worker', timeout: 60_000 },
  ],
})

export { expect } from '@playwright/test'
