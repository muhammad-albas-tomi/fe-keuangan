import { fork } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'
import { generateKeyPairSync } from 'node:crypto'
import { once } from 'node:events'
import { closeSync, openSync } from 'node:fs'
import { join } from 'node:path'

import type { PushPayload } from '#/types/api/notifications'

import { DATABASE_NAME, FE_DIR, WEB_URL, WORK_DIR } from './env.ts'

/** Satu permintaan yang diterima server push palsu. */
export type PushDelivery = {
  endpoint: string
  /** 201 diterima; 410 = langganan sudah dicabut di peramban. */
  status: 201 | 410
  payload: PushPayload
}

export type HostRequest =
  | { type: 'run'; now: string }
  | { type: 'deliveries'; endpoint: string }
  | { type: 'gone'; endpoint: string }

export type HostReply = { id: number; value?: unknown; error?: string }

/** Kunci VAPID sekali pakai; kunci di `.env` BE tidak pernah dipakai tes. */
function vapidEnv(enabled: boolean) {
  if (!enabled) {
    return { VAPID_PUBLIC_KEY: '', VAPID_PRIVATE_KEY: '', VAPID_SUBJECT: '' }
  }

  const { x, y, d } = generateKeyPairSync('ec', {
    namedCurve: 'P-256',
  }).privateKey.export({ format: 'jwk' }) as Record<'x' | 'y' | 'd', string>
  const point = Buffer.concat([
    Buffer.from([4]),
    Buffer.from(x, 'base64url'),
    Buffer.from(y, 'base64url'),
  ])

  return {
    VAPID_PUBLIC_KEY: point.toString('base64url'),
    VAPID_PRIVATE_KEY: d,
    VAPID_SUBJECT: 'mailto:qa@example.test',
  }
}

let started = 0

/**
 * Worker dan API asli dari hasil kompilasi BE di atas DB uji, dengan `now`
 * yang ditentukan tes dan server push palsu. Lihat `worker-host.ts`.
 */
export class FlowWorker {
  private nextId = 1
  private readonly waiting = new Map<number, (reply: HostReply) => void>()
  private readonly child: ChildProcess
  /** Origin HTTP instans ini (`http://localhost:<port acak>`). */
  readonly origin: string

  private constructor(child: ChildProcess, origin: string) {
    this.child = child
    this.origin = origin
    child.on('message', (reply: HostReply) => {
      this.waiting.get(reply.id)?.(reply)
      this.waiting.delete(reply.id)
    })
    child.on('exit', () => {
      for (const [id, resolve] of this.waiting) {
        resolve({ id, error: 'worker-host berhenti' })
      }
      this.waiting.clear()
    })
  }

  static async start({ vapid = true } = {}): Promise<FlowWorker> {
    const apiDir = join(WORK_DIR, 'api')
    const logPath = join(
      WORK_DIR,
      `worker-host-${process.pid}-${++started}.log`,
    )
    const log = openSync(logPath, 'w')
    const child = fork(join(FE_DIR, 'e2e/support/worker-host.ts'), {
      cwd: apiDir,
      execArgv: ['--no-warnings'],
      stdio: ['ignore', log, log, 'ipc'],
      env: {
        ...process.env,
        // Sama dengan `apiEnv` di `e2e/server/start.ts`, kecuali VAPID.
        NODE_PATH: apiDir,
        NODE_ENV: 'test',
        DATABASE_NAME,
        CORS_ORIGINS: WEB_URL,
        AUTH_COOKIE_SECURE: 'true',
        TRUST_PROXY: 'false',
        THROTTLE_AUTH_LIMIT: '100000',
        SCHEDULER_ENABLED: 'false',
        DSN_SENTRY: '',
        ...vapidEnv(vapid),
      },
    })

    closeSync(log)

    const [ready] = (await Promise.race([
      once(child, 'message'),
      once(child, 'exit').then(([code]) => {
        throw new Error(`worker-host berhenti (kode ${code}). Log: ${logPath}`)
      }),
    ])) as [HostReply]

    return new FlowWorker(child, ready.value as string)
  }

  private async ask<T>(request: HostRequest): Promise<T> {
    const id = this.nextId++
    const reply = await new Promise<HostReply>((resolve) => {
      this.waiting.set(id, resolve)
      this.child.send({ ...request, id })
    })

    if (reply.error !== undefined) throw new Error(reply.error)

    return reply.value as T
  }

  /**
   * Satu tick worker lengkap (`SchedulerRunner.run`): zona tertunda, transaksi
   * berulang, snapshot, saran, notifikasi. Bawaan: sekarang, ditambah selisih
   * kecil supaya beda jam DB dan proses ini tidak menyembunyikan transaksi baru.
   * Mengembalikan `false` bila tick lain sedang memegang kunci. Galat langkah
   * (yang oleh pelari hanya dicatat) menggagalkan tes.
   */
  async run(now = new Date(Date.now() + 5_000)): Promise<boolean> {
    const { acquired, errors } = await this.ask<{
      acquired: boolean
      errors: string[]
    }>({ type: 'run', now: now.toISOString() })

    if (errors.length > 0) {
      throw new Error(`Langkah worker gagal: ${errors.join('; ')}`)
    }

    return acquired
  }

  /** Semua kiriman ke satu perangkat (endpoint), urut waktu. */
  deliveries(endpoint: string) {
    return this.ask<PushDelivery[]>({ type: 'deliveries', endpoint })
  }

  /** Peramban mencabut langganan: server push membalas 410 mulai sekarang. */
  async markGone(endpoint: string) {
    await this.ask({ type: 'gone', endpoint })
  }

  async stop() {
    if (this.child.exitCode !== null) return

    const exited = once(this.child, 'exit')

    this.child.kill()
    await exited
  }
}
