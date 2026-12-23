/**
 * Server e2e, dijalankan `webServer` di `playwright.config.ts` (`node e2e/server/start.ts`):
 * cek prasyarat → build FE + kompilasi API (paralel) → buat ulang DB uji → migrasi →
 * API :3101 → `vite preview` :3100. Playwright menunggu :3100 lalu, setelah tes,
 * membunuh seluruh grup proses ini. Log lengkap ada di `WORK_DIR`.
 */
import { spawn } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'
import { once } from 'node:events'
import {
  createWriteStream,
  existsSync,
  mkdirSync,
  rmSync,
  symlinkSync,
} from 'node:fs'
import { connect } from 'node:net'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

import { withDatabase } from '../support/db.ts'
import {
  API_ORIGIN,
  API_PORT,
  API_URL,
  BE_DIR,
  DATABASE_NAME,
  FE_DIR,
  WEB_PORT,
  WEB_URL,
  WORK_DIR,
  databaseConnection,
} from '../support/env.ts'

const API_DIR = join(WORK_DIR, 'api')
const WEB_DIR = join(WORK_DIR, 'web')
const VITE = join(FE_DIR, 'node_modules/vite/bin/vite.js')

const children = new Set<ChildProcess>()

// Keluaran anak masuk berkas log: tanpa warna (FORCE_COLOR dari Playwright).
const baseEnv: NodeJS.ProcessEnv = { ...process.env }
delete baseEnv.FORCE_COLOR

class SetupError extends Error {}

// Playwright sudah memberi awalan `[e2e]` (nama webServer) pada setiap baris.
function log(message: string) {
  console.error(message)
}

function killChildren() {
  for (const child of children) child.kill('SIGKILL')
}

process.on('exit', killChildren)
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => process.exit(1))
}

type RunOptions = { cwd: string; env: NodeJS.ProcessEnv; logName: string }

/** Proses dengan keluaran ke `WORK_DIR/<logName>.log`; tetap dilacak sampai keluar. */
function launch(args: string[], { cwd, env, logName }: RunOptions) {
  const logPath = join(WORK_DIR, `${logName}.log`)
  const logFile = createWriteStream(logPath)
  const child = spawn(process.execPath, args, {
    cwd,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  })

  children.add(child)
  child.stdout.pipe(logFile, { end: false })
  child.stderr.pipe(logFile, { end: false })
  child.once('exit', () => children.delete(child))

  return { child, logPath }
}

/** Jalankan sampai selesai; gagal → `SetupError` dengan path log. */
async function run(label: string, args: string[], options: RunOptions) {
  const { child, logPath } = launch(args, options)
  const [code] = (await once(child, 'exit')) as [number | null]

  if (code !== 0) {
    throw new SetupError(`${label} gagal (kode ${code}). Log: ${logPath}`)
  }
}

async function isPortInUse(port: number) {
  const probe = async (host: string) => {
    const socket = connect({ host, port })

    try {
      await once(socket, 'connect')

      return true
    } catch {
      return false
    } finally {
      socket.destroy()
    }
  }

  const results = await Promise.all([probe('127.0.0.1'), probe('::1')])

  return results.some(Boolean)
}

async function checkPrerequisites() {
  for (const [path, hint] of [
    [join(BE_DIR, 'package.json'), 'atur E2E_BE_DIR ke repo be-keuangan'],
    [join(BE_DIR, 'node_modules'), `jalankan \`pnpm install\` di ${BE_DIR}`],
    [join(BE_DIR, '.env'), `salin .env.example menjadi .env di ${BE_DIR}`],
  ] as const) {
    if (!existsSync(path)) {
      throw new SetupError(
        `Repo BE tidak lengkap: ${path} tidak ada (${hint}).`,
      )
    }
  }

  for (const port of [WEB_PORT, API_PORT]) {
    if (await isPortInUse(port)) {
      throw new SetupError(
        `Port ${port} sudah dipakai proses lain. Hentikan proses itu dulu (\`lsof -nP -iTCP:${port} -sTCP:LISTEN\`).`,
      )
    }
  }

  const { host, port } = databaseConnection()

  try {
    await withDatabase(async () => undefined, 'postgres')
  } catch (error) {
    // Koneksi ditolak di ::1 dan 127.0.0.1 → AggregateError tanpa `message`.
    const { code, message } = error as NodeJS.ErrnoException

    throw new SetupError(
      `Postgres di ${host}:${port} tidak bisa dihubungi (${code ?? message}). Jalankan \`docker compose up -d postgres\` di ${BE_DIR}.`,
    )
  }
}

function buildWeb() {
  return run(
    'Build FE',
    [VITE, 'build', '--outDir', WEB_DIR, '--emptyOutDir', '--logLevel', 'warn'],
    {
      cwd: FE_DIR,
      logName: 'web-build',
      env: {
        ...baseEnv,
        NODE_ENV: 'production',
        API_URL,
        // Error dari tes tidak dikirim ke GlitchTip, sourcemap tidak diunggah.
        GLITCHTIP_DSN: '',
        GLITCHTIP_RELEASE: '',
        PRIVATE_GLITCHTIP_AUTH_TOKEN: '',
      },
    },
  )
}

const apiEnv: NodeJS.ProcessEnv = {
  ...baseEnv,
  // Kode BE mengimpor `src/...` (baseUrl). `nest build` menulis ulang path itu,
  // `tsc` tidak: `API_DIR/src` → `dist` dan NODE_PATH membuatnya ter-resolve.
  NODE_PATH: API_DIR,
  NODE_ENV: 'test',
  PORT: String(API_PORT),
  DATABASE_NAME,
  CORS_ORIGINS: WEB_URL,
  AUTH_COOKIE_SECURE: 'true',
  TRUST_PROXY: 'false',
  // Semua permintaan datang dari satu IP; batas produksi (10/menit) akan
  // membuat suite panjang tersandung 429. Uji 429 lewat `page.route`.
  THROTTLE_AUTH_LIMIT: '100000',
  // Tick cron tidak boleh mengubah data di tengah tes.
  SCHEDULER_ENABLED: 'false',
  DSN_SENTRY: '',
}

/**
 * Kompilasi ke folder sementara: `dist/` repo BE dipakai server dev, jadi
 * tidak boleh disentuh. Path entitas/migrasi `database.ts` relatif ke cwd
 * (`dist/**`), karena itu API dan migrasi dijalankan dengan cwd = `API_DIR`.
 */
async function compileApi() {
  mkdirSync(API_DIR, { recursive: true })
  symlinkSync(join(BE_DIR, 'node_modules'), join(API_DIR, 'node_modules'))
  symlinkSync(join(BE_DIR, '.env'), join(API_DIR, '.env'))
  symlinkSync(join(API_DIR, 'dist'), join(API_DIR, 'src'))

  await run(
    'Kompilasi API',
    [
      join(BE_DIR, 'node_modules/typescript/bin/tsc'),
      '-p',
      join(BE_DIR, 'tsconfig.build.json'),
      '--outDir',
      join(API_DIR, 'dist'),
      '--incremental',
      'false',
      '--declaration',
      'false',
    ],
    { cwd: BE_DIR, env: baseEnv, logName: 'api-build' },
  )
}

async function recreateDatabase() {
  await withDatabase(async (client) => {
    await client.query(
      `DROP DATABASE IF EXISTS "${DATABASE_NAME}" WITH (FORCE)`,
    )
    await client.query(`CREATE DATABASE "${DATABASE_NAME}"`)
  }, 'postgres')
}

function migrate() {
  return run(
    'Migrasi DB',
    [
      join(API_DIR, 'node_modules/typeorm/cli.js'),
      'migration:run',
      '-d',
      'dist/database/database.js',
    ],
    { cwd: API_DIR, env: apiEnv, logName: 'migrate' },
  )
}

/** Siap = HTTP menjawab apa pun. Proses keluar lebih dulu → gagal. */
async function startApi() {
  const { child, logPath } = launch(['dist/main.js'], {
    cwd: API_DIR,
    env: apiEnv,
    logName: 'api',
  })
  const exited = once(child, 'exit').then(([code]) => {
    throw new SetupError(`API berhenti (kode ${String(code)}). Log: ${logPath}`)
  })
  const ready = (async () => {
    const deadline = Date.now() + 60_000

    while (Date.now() < deadline) {
      try {
        await fetch(`${API_ORIGIN}/api/iqro`, {
          signal: AbortSignal.timeout(2_000),
        })

        return
      } catch {
        await delay(250)
      }
    }

    throw new SetupError(`API tidak menjawab dalam 60 detik. Log: ${logPath}`)
  })()

  await Promise.race([ready, exited])
  // Setelah siap, mati di tengah tes hanya dilaporkan; tes akan gagal sendiri.
  exited.catch((error: unknown) => log(String(error)))
}

function startWeb() {
  const { child, logPath } = launch(
    [
      VITE,
      'preview',
      '--outDir',
      WEB_DIR,
      '--port',
      String(WEB_PORT),
      '--strictPort',
    ],
    { cwd: FE_DIR, env: baseEnv, logName: 'web' },
  )

  child.once('exit', (code) =>
    log(`vite preview berhenti (kode ${code}). Log: ${logPath}`),
  )
}

async function main() {
  await checkPrerequisites()
  rmSync(WORK_DIR, { recursive: true, force: true })
  mkdirSync(WORK_DIR, { recursive: true })

  log(`Build FE dan kompilasi API (${BE_DIR}) ke ${WORK_DIR} ...`)
  await Promise.all([buildWeb(), compileApi()])

  log(`DB ${DATABASE_NAME}: buat ulang dan migrasi ...`)
  await recreateDatabase()
  await migrate()

  await startApi()
  log(`API siap di ${API_URL}`)
  startWeb()
}

main().catch((error: unknown) => {
  log(
    error instanceof SetupError
      ? error.message
      : error instanceof Error
        ? (error.stack ?? error.message)
        : String(error),
  )
  process.exit(1)
})
