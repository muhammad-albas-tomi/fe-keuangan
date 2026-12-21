import '../db/structured-clone'
import 'fake-indexeddb/auto'
import { deleteDB } from 'idb'

import { closeDb, getDb } from '#/lib/db/database'
import { enqueue, listPending, markSending } from '#/lib/db/outbox'
import type { OutboxResult } from '#/lib/db/outbox'
import { DB_NAME } from '#/lib/db/schema'
import type { OutboxOperation } from '#/lib/db/schema'
import { SYNC_LOCK_NAME, createSyncRunner } from '#/lib/sync/runner'
import type { SyncRunner, SyncRunnerOptions } from '#/lib/sync/runner'

import { makeTransactionInput } from '../db/fixtures'

const runners: SyncRunner[] = []

function setup(overrides: Partial<SyncRunnerOptions> = {}) {
  const push = jest.fn((operations: OutboxOperation[]) =>
    Promise.resolve(
      operations.map<OutboxResult>((operation) => ({
        clientId: operation.clientId,
        status: 'created',
      })),
    ),
  )
  const isOnline = jest.fn(() => true)
  const isAuthenticated = jest.fn(() => true)
  const runner = createSyncRunner({
    push,
    isOnline,
    isAuthenticated,
    ...overrides,
  })

  runners.push(runner)

  return { runner, push, isOnline, isAuthenticated }
}

function enqueueCreate(id: string) {
  return enqueue({
    entity: 'transaction',
    id,
    baseVersion: null,
    data: makeTransactionInput(),
  })
}

async function getOperation(clientId: string) {
  const db = await getDb()

  return db.get('outbox', clientId)
}

function installLocks(available: boolean) {
  const request = jest.fn(
    (
      _name: string,
      _options: LockOptions,
      callback: (lock: Lock | null) => Promise<boolean>,
    ) =>
      callback(available ? { name: SYNC_LOCK_NAME, mode: 'exclusive' } : null),
  )

  Object.defineProperty(navigator, 'locks', {
    configurable: true,
    value: { request },
  })

  return request
}

afterEach(async () => {
  runners.splice(0).forEach((runner) => runner.stop())
  Reflect.deleteProperty(navigator, 'locks')
  Reflect.deleteProperty(document, 'visibilityState')
  jest.useRealTimers()
  await closeDb()
  await deleteDB(DB_NAME)
})

describe('lib/sync/runner', () => {
  it('tidak berjalan saat belum terautentikasi (D-18)', async () => {
    const { runner, push } = setup({ isAuthenticated: () => false })
    const operation = await enqueueCreate('tx-1')

    await runner.run()

    expect(push).not.toHaveBeenCalled()
    expect(await getOperation(operation.clientId)).toMatchObject({
      status: 'pending',
      attempts: 0,
    })
  })

  it('tidak berjalan saat offline', async () => {
    const { runner, push } = setup({ isOnline: () => false })
    await enqueueCreate('tx-1')

    await runner.run()

    expect(push).not.toHaveBeenCalled()
    expect(runner.getRetryDelay()).toBeNull()
  })

  it('mengirim operasi pending urut antre dan menyimpan status balasan', async () => {
    const first = await enqueueCreate('tx-1')
    const second = await enqueueCreate('tx-2')
    const { runner, push } = setup()

    push.mockResolvedValueOnce([
      { clientId: first.clientId, status: 'created' },
      { clientId: second.clientId, status: 'conflict', error: 'versi' },
    ])
    await runner.run()

    expect(push).toHaveBeenCalledWith([
      { ...first, status: 'sending', attempts: 1 },
      { ...second, status: 'sending', attempts: 1 },
    ])
    // Yang sudah dikonfirmasi dibuang; `conflict` menunggu pengguna.
    expect(await getOperation(first.clientId)).toBeUndefined()
    expect(await getOperation(second.clientId)).toMatchObject({
      status: 'conflict',
      lastError: 'versi',
    })
    expect(runner.getRetryDelay()).toBeNull()
  })

  it('tidak memanggil push bila antrean kosong', async () => {
    const { runner, push } = setup()

    await runner.run()

    expect(push).not.toHaveBeenCalled()
  })

  it('dua pemicu bersamaan hanya menghasilkan satu push (single-flight)', async () => {
    await enqueueCreate('tx-1')
    await enqueueCreate('tx-2')
    const { runner, push } = setup()

    await Promise.all([runner.run(), runner.run()])

    expect(push).toHaveBeenCalledTimes(1)
    expect(push.mock.calls[0]?.[0]).toHaveLength(2)
  })

  it('operasi yang diantre selama push ikut terkirim sebelum selesai', async () => {
    const first = await enqueueCreate('tx-1')
    let late: OutboxOperation | undefined
    const { runner, push } = setup()

    push.mockImplementationOnce(async (operations) => {
      late = await enqueueCreate('tx-2')
      void runner.run()

      return operations.map((operation) => ({
        clientId: operation.clientId,
        status: 'created' as const,
      }))
    })

    await runner.run()

    expect(push).toHaveBeenCalledTimes(2)
    expect(push.mock.calls.map(([ops]) => ops.map((op) => op.id))).toEqual([
      [first.id],
      ['tx-2'],
    ])
    expect(await getOperation(late?.clientId ?? '')).toBeUndefined()
  })

  it('berhenti di antara batch bila sesi berakhir', async () => {
    await enqueueCreate('tx-1')
    await enqueueCreate('tx-2')
    let authenticated = true
    const { runner, push } = setup({
      batchSize: 1,
      isAuthenticated: () => authenticated,
    })

    push.mockImplementationOnce((operations) => {
      authenticated = false

      return Promise.resolve(
        operations.map((operation) => ({
          clientId: operation.clientId,
          status: 'created' as const,
        })),
      )
    })

    await runner.run()

    expect(push).toHaveBeenCalledTimes(1)
    expect((await listPending()).map((op) => op.id)).toEqual(['tx-2'])
  })

  it('backoff eksponensial naik setiap gagal, dibatasi, dan reset saat berhasil', async () => {
    const operation = await enqueueCreate('tx-1')
    const { runner, push } = setup({ baseDelayMs: 1_000, maxDelayMs: 3_000 })

    push.mockRejectedValue(new Error('Network Error'))

    await runner.run()
    expect(runner.getRetryDelay()).toBe(1_000)
    expect(await getOperation(operation.clientId)).toMatchObject({
      status: 'pending',
      attempts: 1,
      lastError: 'Network Error',
    })

    await runner.run()
    expect(runner.getRetryDelay()).toBe(2_000)

    await runner.run()
    expect(runner.getRetryDelay()).toBe(3_000)

    push.mockReset()
    push.mockImplementation((operations) =>
      Promise.resolve(
        operations.map((op) => ({
          clientId: op.clientId,
          status: 'created' as const,
        })),
      ),
    )
    await runner.run()
    expect(runner.getRetryDelay()).toBeNull()
    expect(await getOperation(operation.clientId)).toBeUndefined()

    await enqueueCreate('tx-2')
    push.mockRejectedValueOnce('timeout')
    await runner.run()
    expect(runner.getRetryDelay()).toBe(1_000)
    expect((await listPending())[0]?.lastError).toBe('timeout')
  })

  it('menjalankan ulang otomatis setelah jeda backoff', async () => {
    jest.useFakeTimers()
    const operation = await enqueueCreate('tx-1')
    const { runner, push, isAuthenticated } = setup()

    push.mockRejectedValueOnce(new Error('Network Error'))
    await runner.run()
    isAuthenticated.mockClear()

    jest.advanceTimersByTime(999)
    expect(isAuthenticated).not.toHaveBeenCalled()

    jest.advanceTimersByTime(1)
    expect(isAuthenticated).toHaveBeenCalled()

    await runner.run()
    expect(push).toHaveBeenCalledTimes(2)
    expect(await getOperation(operation.clientId)).toBeUndefined()
  })

  it('operasi tanpa balasan server dianggap gagal dan dicoba lagi', async () => {
    const operation = await enqueueCreate('tx-1')
    const { runner, push } = setup()

    push.mockResolvedValueOnce([])
    await runner.run()

    expect(runner.getRetryDelay()).toBe(1_000)
    expect(await getOperation(operation.clientId)).toMatchObject({
      status: 'pending',
      lastError: 'Server tidak membalas status operasi.',
    })
  })

  it('mengirim ulang operasi sending yatim dari sesi sebelumnya', async () => {
    const operation = await enqueueCreate('tx-1')
    await markSending([operation.clientId])
    const { runner, push } = setup()

    await runner.run()

    expect(push).toHaveBeenCalledWith([
      { ...operation, status: 'sending', attempts: 2 },
    ])
  })

  it('start memicu dari online dan visibilitychange, stop melepasnya', async () => {
    let visibility: DocumentVisibilityState = 'hidden'
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => visibility,
    })
    const { runner, isAuthenticated } = setup()

    runner.start()
    expect(isAuthenticated).toHaveBeenCalledTimes(1)
    await runner.run()

    isAuthenticated.mockClear()
    window.dispatchEvent(new Event('online'))
    expect(isAuthenticated).toHaveBeenCalledTimes(1)
    await runner.run()

    isAuthenticated.mockClear()
    document.dispatchEvent(new Event('visibilitychange'))
    expect(isAuthenticated).not.toHaveBeenCalled()

    visibility = 'visible'
    document.dispatchEvent(new Event('visibilitychange'))
    expect(isAuthenticated).toHaveBeenCalledTimes(1)
    await runner.run()

    runner.stop()
    isAuthenticated.mockClear()
    window.dispatchEvent(new Event('online'))
    document.dispatchEvent(new Event('visibilitychange'))
    expect(isAuthenticated).not.toHaveBeenCalled()
  })

  it('stop membatalkan percobaan ulang yang terjadwal', async () => {
    jest.useFakeTimers()
    await enqueueCreate('tx-1')
    const { runner, push, isAuthenticated } = setup()

    push.mockRejectedValueOnce(new Error('Network Error'))
    await runner.run()
    runner.stop()
    isAuthenticated.mockClear()

    jest.advanceTimersByTime(60_000)

    expect(runner.getRetryDelay()).toBeNull()
    expect(isAuthenticated).not.toHaveBeenCalled()
  })

  it('memakai navigator.locks agar hanya satu tab yang sinkron', async () => {
    const request = installLocks(true)
    await enqueueCreate('tx-1')
    const { runner, push } = setup()

    await runner.run()

    expect(request).toHaveBeenCalledWith(
      SYNC_LOCK_NAME,
      { ifAvailable: true },
      expect.any(Function),
    )
    expect(push).toHaveBeenCalledTimes(1)
  })

  it('kalah kunci lintas tab tidak mereset backoff', async () => {
    await enqueueCreate('tx-1')
    const { runner, push } = setup()

    push.mockRejectedValue(new Error('Network Error'))
    await runner.run()
    await runner.run()
    expect(runner.getRetryDelay()).toBe(2_000)

    installLocks(false)
    await runner.run()
    expect(push).toHaveBeenCalledTimes(2)

    installLocks(true)
    await runner.run()
    expect(push).toHaveBeenCalledTimes(3)
    expect(runner.getRetryDelay()).toBe(4_000)
  })

  it('melewati giliran bila kunci sinkron dipegang tab lain', async () => {
    installLocks(false)
    const operation = await enqueueCreate('tx-1')
    const { runner, push } = setup()

    await runner.run()

    expect(push).not.toHaveBeenCalled()
    expect(await getOperation(operation.clientId)).toMatchObject({
      status: 'pending',
    })
  })
  describe('pull', () => {
    it('dipanggil setelah antrean kosong, walau tidak ada yang dikirim', async () => {
      const calls: string[] = []
      const pull = jest.fn(() => {
        calls.push('pull')

        return Promise.resolve()
      })
      const { runner, push } = setup({ pull })

      push.mockImplementation((operations) => {
        calls.push('push')

        return Promise.resolve(
          operations.map((operation) => ({
            clientId: operation.clientId,
            status: 'created' as const,
          })),
        )
      })
      await runner.run()
      await enqueueCreate('tx-1')
      await runner.run()

      expect(calls).toEqual(['pull', 'push', 'pull'])
    })

    it('tidak dipanggil bila push gagal, dan kegagalannya masuk backoff', async () => {
      await enqueueCreate('tx-1')
      const pull = jest.fn(() => Promise.resolve())
      const { runner, push } = setup({ pull })

      push.mockRejectedValueOnce(new Error('Network Error'))
      await runner.run()

      expect(pull).not.toHaveBeenCalled()
      expect(runner.getRetryDelay()).toBe(1_000)
    })

    it('kegagalan pull dijadwalkan ulang tanpa menghilangkan hasil push', async () => {
      const operation = await enqueueCreate('tx-1')
      const pull = jest.fn(() => Promise.reject(new Error('503')))
      const { runner } = setup({ pull })

      await runner.run()

      expect(runner.getRetryDelay()).toBe(1_000)
      expect(await getOperation(operation.clientId)).toBeUndefined()
    })

    it('tidak dipanggil bila sesi berakhir di tengah sinkron', async () => {
      await enqueueCreate('tx-1')
      let authenticated = true
      const pull = jest.fn(() => Promise.resolve())
      const { runner, push } = setup({
        pull,
        isAuthenticated: () => authenticated,
      })

      push.mockImplementationOnce((operations) => {
        authenticated = false

        return Promise.resolve(
          operations.map((operation) => ({
            clientId: operation.clientId,
            status: 'created' as const,
          })),
        )
      })
      await runner.run()

      expect(pull).not.toHaveBeenCalled()
    })

    it('pemicu yang datang selama pull menambah satu putaran lagi', async () => {
      const started: { runner?: SyncRunner } = {}
      const pull = jest.fn(async () => {
        if (pull.mock.calls.length === 1) {
          await enqueueCreate('tx-late')
          void started.runner?.run()
        }
      })
      const setupResult = setup({ pull })

      started.runner = setupResult.runner
      await setupResult.runner.run()

      expect(setupResult.push).toHaveBeenCalledTimes(1)
      expect(pull).toHaveBeenCalledTimes(2)
    })
  })
})
