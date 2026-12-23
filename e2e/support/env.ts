import { existsSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseEnv } from 'node:util'

// Dipakai `playwright.config.ts`, tes, dan `e2e/server/start.ts` (dijalankan
// `node` langsung): hanya sintaks TS yang bisa dihapus, impor relatif ber-`.ts`.

export const FE_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../..')

export const WEB_PORT = 3100
export const API_PORT = 3101
export const WEB_URL = `http://localhost:${WEB_PORT}`
export const API_ORIGIN = `http://localhost:${API_PORT}`
export const API_URL = `${API_ORIGIN}/api/v1`

/** Repo BE; bawaan saudara repo FE. */
export const BE_DIR = resolve(
  FE_DIR,
  process.env.E2E_BE_DIR ?? '../be-keuangan',
)

/** Hasil build FE, hasil kompilasi API, dan log. Dibuat ulang setiap run. */
export const WORK_DIR = join(tmpdir(), 'batas-harian-e2e')

const TEST_DATABASE_PATTERN = /^keuangan_test_[a-z0-9_]+$/

/** DB uji dihapus dan dibuat ulang setiap run: hanya nama `keuangan_test_*`. */
export const DATABASE_NAME =
  process.env.E2E_DATABASE_NAME ?? 'keuangan_test_e2e'

if (!TEST_DATABASE_PATTERN.test(DATABASE_NAME)) {
  throw new Error(
    `E2E_DATABASE_NAME="${DATABASE_NAME}" ditolak: DB uji wajib berawalan "keuangan_test_" (huruf kecil, angka, garis bawah).`,
  )
}

export type DatabaseConnection = {
  host: string
  port: number
  user: string
  password: string
  database: string
}

/**
 * Kredensial Postgres sama dengan API uji: `DATABASE_*` dari env shell, lalu
 * dari `.env` repo BE (urutan yang sama dengan `ConfigModule`).
 */
export function databaseConnection(
  database: string = DATABASE_NAME,
): DatabaseConnection {
  const envFile = join(BE_DIR, '.env')
  const fromFile: Record<string, string | undefined> = existsSync(envFile)
    ? parseEnv(readFileSync(envFile, 'utf8'))
    : {}

  const read = (key: string) => {
    const value = process.env[key] ?? fromFile[key]

    if (!value) {
      throw new Error(`${key} tidak di-set di env maupun di ${envFile}.`)
    }

    return value
  }

  return {
    host: read('DATABASE_HOST'),
    port: Number(read('DATABASE_PORT')),
    user: read('DATABASE_USERNAME'),
    password: read('DATABASE_PASSWORD'),
    database,
  }
}
