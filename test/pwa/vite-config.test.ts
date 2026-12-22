import { existsSync } from 'node:fs'
import { join } from 'node:path'
import type { ConfigEnv } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

import config from '../../vite.config'

// Plugin Vite asli (paket ESM yang sebagian tidak bisa di-resolve resolver
// CJS Jest) diganti tiruan; yang diuji hanya opsi yang diteruskan ke VitePWA.
jest.mock(
  'vite',
  () => ({ defineConfig: (value: unknown) => value, loadEnv: () => ({}) }),
  { virtual: true },
)
jest.mock('vite-plugin-pwa', () => ({ VitePWA: jest.fn(() => []) }), {
  virtual: true,
})
jest.mock('@sentry/vite-plugin', () => ({ sentryVitePlugin: jest.fn() }), {
  virtual: true,
})
jest.mock('@tanstack/devtools-vite', () => ({ devtools: jest.fn() }), {
  virtual: true,
})
jest.mock(
  '@tanstack/router-plugin/vite',
  () => ({ tanstackRouter: jest.fn() }),
  { virtual: true },
)
jest.mock(
  '@tailwindcss/vite',
  () => ({ __esModule: true, default: jest.fn() }),
  { virtual: true },
)
jest.mock(
  '@vitejs/plugin-react',
  () => ({ __esModule: true, default: jest.fn() }),
  { virtual: true },
)

function pwaOptions() {
  if (typeof config !== 'function') throw new Error('config bukan fungsi')

  const env: ConfigEnv = {
    command: 'build',
    mode: 'production',
    isSsrBuild: false,
    isPreview: false,
  }
  void config(env)

  const options = jest.mocked(VitePWA).mock.calls.at(-1)?.[0]
  if (!options) throw new Error('VitePWA tidak dipanggil')

  return options
}

describe('vite.config: service worker (K-S4-2a)', () => {
  it('sw.js memuat push-handler.js, dan berkasnya ada di public/ (tersaji di akar dist/)', () => {
    const importScripts = pwaOptions().workbox?.importScripts

    expect(importScripts).toEqual(['push-handler.js'])
    // Berkas yang hilang membuat importScripts gagal dan SW tidak terpasang
    // (offline mati).
    for (const file of importScripts ?? []) {
      expect(existsSync(join(process.cwd(), 'public', file))).toBe(true)
    }
  })

  it('strategi lain tetap: generateSW, prompt (A-8), tanpa runtimeCaching', () => {
    const options = pwaOptions()

    expect(options.strategies).toBeUndefined()
    expect(options.registerType).toBe('prompt')
    expect(options.workbox?.runtimeCaching).toBeUndefined()
    expect(options.workbox?.navigateFallbackDenylist).toEqual([/^\/api\//])
  })
})
