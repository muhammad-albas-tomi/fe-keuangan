/** @type {import('jest').Config} */
export default {
  testEnvironment: 'jsdom',
  setupFilesAfterEnv: ['<rootDir>/test/setup.ts'],
  testMatch: ['<rootDir>/test/**/*.test.{ts,tsx}'],
  transform: {
    '^.+\\.(t|j)sx?$': [
      '@swc/jest',
      {
        jsc: {
          target: 'es2022',
          parser: { syntax: 'typescript', tsx: true },
          transform: { react: { runtime: 'automatic' } },
        },
      },
    ],
  },
  moduleNameMapper: {
    // src/config/env.ts memakai import.meta.env (tidak bisa ditransform ke
    // CJS oleh swc/jest), jadi semua test memakai mock ini.
    '^#/config/env$': '<rootDir>/test/env-mock.ts',
    '^\\./config/env$': '<rootDir>/test/env-mock.ts',
    '^\\./env$': '<rootDir>/test/env-mock.ts',
    '^#/(.*)$': '<rootDir>/src/$1',
    '^@/(.*)$': '<rootDir>/src/$1',
    '^@tanstack/react-devtools$': '<rootDir>/test/devtools-mock.tsx',
    // Virtual module vite-plugin-pwa hanya ada saat build Vite.
    '^virtual:pwa-register/react$': '<rootDir>/test/mocks/pwa-register.ts',
    '\\.(css)$': '<rootDir>/test/style-mock.ts',
  },
  collectCoverageFrom: [
    'src/**/*.{ts,tsx}',
    '!src/routeTree.gen.ts',
    '!src/config/env.ts',
  ],
  maxWorkers: 1,
  coverageThreshold: {
    global: {
      branches: 90,
      functions: 90,
      lines: 90,
      statements: 90,
    },
  },
}
