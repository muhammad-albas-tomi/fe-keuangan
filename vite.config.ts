import { sentryVitePlugin } from '@sentry/vite-plugin'
import { devtools } from '@tanstack/devtools-vite'
import { defineConfig, loadEnv } from 'vite'

import { tanstackRouter } from '@tanstack/router-plugin/vite'

import tailwindcss from '@tailwindcss/vite'
import viteReact from '@vitejs/plugin-react'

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
