import { sentryVitePlugin } from '@sentry/vite-plugin'
import { devtools } from '@tanstack/devtools-vite'
import { defineConfig, loadEnv } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

import { tanstackRouter } from '@tanstack/router-plugin/vite'

import tailwindcss from '@tailwindcss/vite'
import viteReact from '@vitejs/plugin-react'

// ⚠ Sementara (tanpa Figma, T-4): samakan dengan meta theme-color di index.html.
const THEME_COLOR = '#1c4a18'

const config = defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')

  return {
    envPrefix: ['API_', 'AUTH_', 'GLITCHTIP_'],
    resolve: { tsconfigPaths: true },
    build: {
      sourcemap: 'hidden',
    },
    plugins: [
      devtools(),
      tailwindcss(),
      tanstackRouter({ target: 'react', autoCodeSplitting: true }),
      viteReact(),
      VitePWA({
        // A-8: SW baru menunggu persetujuan pengguna (PwaUpdatePrompt).
        registerType: 'prompt',
        // Registrasi lewat virtual:pwa-register/react di PwaUpdatePrompt.
        injectRegister: null,
        // Ikon sudah masuk lewat globPatterns; cegah entri precache ganda.
        includeManifestIcons: false,
        manifest: {
          id: '/',
          name: 'Batas Harian',
          short_name: 'Batas Harian',
          description: 'Tahu batas belanja hari ini, tetap jalan saat offline.',
          lang: 'id',
          dir: 'ltr',
          start_url: '/',
          scope: '/',
          display: 'standalone',
          orientation: 'portrait',
          theme_color: THEME_COLOR,
          background_color: '#f6f9ee',
          // ⚠ Ikon placeholder sementara sampai ada desain (T-4).
          icons: [
            {
              src: '/icons/icon-192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/icons/icon-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/icons/icon-maskable-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
          // F05-7: pintasan pencatatan; Beranda menangani ?aksi=catat (S2).
          shortcuts: [
            {
              name: 'Catat pengeluaran',
              short_name: 'Catat',
              url: '/?aksi=catat',
              icons: [
                {
                  src: '/icons/shortcut-catat-96.png',
                  sizes: '96x96',
                  type: 'image/png',
                },
              ],
            },
          ],
        },
        workbox: {
          // Hanya app shell statis. Respons /api (data pribadi) tidak pernah
          // di-cache: tidak ada runtimeCaching, dan navigasi ke /api tidak
          // dijawab index.html.
          // manifest.webmanifest ditambahkan plugin secara otomatis.
          globPatterns: ['**/*.{js,css,html,svg,png}'],
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [/^\/api\//],
          cleanupOutdatedCaches: true,
          // K-S4-2a: penangan `push`/`notificationclick` (F10-2) dari berkas
          // statis public/push-handler.js, tersaji di akar dist/ di samping
          // sw.js. Strategi generateSW dan precache tidak berubah.
          importScripts: ['push-handler.js'],
        },
      }),
      !!env.PRIVATE_GLITCHTIP_AUTH_TOKEN && !!env.GLITCHTIP_RELEASE
        ? sentryVitePlugin({
            url: env.PRIVATE_GLITCHTIP_URL,
            authToken: env.PRIVATE_GLITCHTIP_AUTH_TOKEN,
            org: env.PRIVATE_GLITCHTIP_ORG,
            project: env.PRIVATE_GLITCHTIP_PROJECT,
            release: {
              name: env.GLITCHTIP_RELEASE,
              inject: false,
            },
            sourcemaps: {
              filesToDeleteAfterUpload: ['./dist/**/*.map'],
            },
          })
        : undefined,
    ],
  }
})

export default config
