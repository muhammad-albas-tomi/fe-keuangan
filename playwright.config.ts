import { defineConfig, devices } from '@playwright/test'

import { WEB_PORT, WEB_URL } from './e2e/support/env.ts'

// `pnpm test:e2e`: server (API + FE hasil build) disiapkan dari nol oleh
// e2e/server/start.ts. Lihat docs/TECHNICAL_DOCUMENTATION.md §9.
export default defineConfig({
  testDir: './e2e',
  outputDir: './test-results',
  retries: 0,
  forbidOnly: !!process.env.CI,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: WEB_URL,
    locale: 'id-ID',
    timezoneId: 'Asia/Jakarta',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'ponsel',
      use: {
        ...devices['Pixel 7'],
        viewport: { width: 375, height: 812 },
        screen: { width: 375, height: 812 },
      },
    },
  ],
  webServer: {
    name: 'e2e',
    command: 'node --no-warnings e2e/server/start.ts',
    // `port`, bukan `url`: cek "port terpakai" lewat TCP tidak menggantung
    // pada pendengar yang tidak menjawab HTTP.
    port: WEB_PORT,
    reuseExistingServer: false,
    timeout: 300_000,
  },
})
