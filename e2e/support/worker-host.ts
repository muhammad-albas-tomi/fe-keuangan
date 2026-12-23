/**
 * Proses anak `FlowWorker` (`worker.ts`), dijalankan `node` dengan cwd = API
 * hasil kompilasi (`WORK_DIR/api`). Merakit `AppModule` asli di atas DB uji:
 * worker dijalankan lewat `SchedulerRunner.run(now)` dan HTTP dilayani di port
 * acak. Yang diganti HANYA `PushSender.send` (server push palsu): muatan
 * dicatat, tidak ada yang dikirim ke internet.
 */
import { createRequire } from 'node:module'
import { join } from 'node:path'

import type { HostReply, HostRequest, PushDelivery } from './worker.ts'

const load = createRequire(join(process.cwd(), 'dist/main.js'))

if (!/^keuangan_test_[a-z0-9_]+$/.test(process.env.DATABASE_NAME ?? '')) {
  throw new Error('worker-host hanya boleh memakai DB keuangan_test_*')
}

// Pengaman kedua: `web-push` memakai `https.request`; kebocoran apa pun gagal.
load('node:https').request = () => {
  throw new Error('Jaringan keluar dilarang di proses uji')
}

const { NestFactory } = load('@nestjs/core')
const { AppModule } = load('./app.module')
const { configureApp } = load('./bootstrap/configure-app')
const { SchedulerRunner } = load('./modules/jobs/scheduler-runner.service')
const { PushSender } = load('./modules/notifications/push/push-sender')

const deliveries: PushDelivery[] = []
const goneEndpoints = new Set<string>()
let errors: string[] = []

const app = await NestFactory.create(AppModule, {
  logger: {
    log: () => undefined,
    warn: (message: unknown) => console.log('WARN', message),
    error: (message: unknown, ...rest: unknown[]) => {
      console.log('ERROR', message, ...rest)
      errors.push(String(message))
    },
  },
})

configureApp(app)

app.get(PushSender, { strict: false }).send = async (
  { endpoint }: { endpoint: string },
  payload: string,
) => {
  const status = goneEndpoints.has(endpoint) ? 410 : 201

  deliveries.push({ endpoint, status, payload: JSON.parse(payload) })

  return status
}

await app.listen(0, 'localhost')

const runner = app.get(SchedulerRunner, { strict: false })

async function handle(request: HostRequest): Promise<unknown> {
  switch (request.type) {
    case 'run': {
      errors = []
      const acquired: boolean = await runner.run(new Date(request.now))

      return { acquired, errors }
    }
    case 'deliveries':
      return deliveries.filter(({ endpoint }) => endpoint === request.endpoint)
    case 'gone':
      goneEndpoints.add(request.endpoint)

      return null
  }
}

function reply(message: HostReply) {
  process.send?.(message)
}

process.on('message', (request: HostRequest & { id: number }) => {
  handle(request).then(
    (value) => reply({ id: request.id, value }),
    (error: unknown) => reply({ id: request.id, error: String(error) }),
  )
})
// Proses Playwright berakhir (juga bila dibunuh) → ikut berhenti.
process.on('disconnect', () => process.exit(0))

reply({
  id: 0,
  value: `http://localhost:${app.getHttpServer().address().port}`,
})
