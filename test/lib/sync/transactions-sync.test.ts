import '../db/structured-clone'
import 'fake-indexeddb/auto'
import type { AxiosResponse, InternalAxiosRequestConfig } from 'axios'
import { deleteDB } from 'idb'

import { authHttp } from '#/lib/auth'
import { authStore, defaultInitState } from '#/lib/auth/store'
import { api, navigation } from '#/lib/axios'
import { closeDb, getDb } from '#/lib/db/database'
import { ensureOwner } from '#/lib/db/owner'
import { enqueue, listNeedsAttention, markSending } from '#/lib/db/outbox'
import {
  DB_NAME,
  SYNC_CURSOR_KEY,
  SYNC_INITIAL_PULLED_KEY,
} from '#/lib/db/schema'
import { kvGet, kvSet } from '#/lib/db/stores'
import { SYNC_LAST_SYNCED_KEY } from '#/lib/sync/status'
import { createTransactionSyncRunner } from '#/lib/sync/transactions-sync'
import type { SyncRunner } from '#/lib/sync/runner'
import type { SyncResultDto } from '#/types/api/sync'
import type { TransactionInput } from '#/types/api/transaction'

import { httpError, makeSession, makeUser, ok } from '../auth/fixtures'
import { makeTransaction, makeTransactionInput } from '../db/fixtures'
import { FakeSyncServer } from './fake-server'

type Adapter = (config: InternalAxiosRequestConfig) => Promise<AxiosResponse>

const runners: SyncRunner[] = []
let server: FakeSyncServer

function newRunner() {
  const runner = createTransactionSyncRunner()

  runners.push(runner)

  return runner
}

function enqueueCreate(id: string, overrides: Partial<TransactionInput> = {}) {
  return enqueue({
    entity: 'transaction',
    id,
    baseVersion: null,
    data: makeTransactionInput(overrides),
  })
}

function enqueueUpdate(
  id: string,
  baseVersion: number,
  overrides: Partial<TransactionInput> = {},
) {
  return enqueue({
    entity: 'transaction',
    id,
    baseVersion,
    data: makeTransactionInput(overrides),
  })
}

async function outboxRows() {
  const db = await getDb()

  return (await db.getAll('outbox')).sort((a, b) =>
    a.createdAt < b.createdAt ? -1 : 1,
  )
}

async function mirror() {
  const db = await getDb()

  return db.getAll('transactions')
}

// Membungkus adapter `api` agar satu request bisa diubah/dihentikan.
function wrapAdapter(
  around: (
    inner: Adapter,
    config: InternalAxiosRequestConfig,
  ) => Promise<AxiosResponse>,
) {
  const inner = api.defaults.adapter as Adapter

  api.defaults.adapter = async (config) => around(inner, config)
}

beforeEach(async () => {
  server = new FakeSyncServer()
  server.install(api)
  authStore.setState(defaultInitState)
  authStore.getState().setSession(makeSession('access'))
  await ensureOwner(makeUser().id)
})

afterEach(async () => {
  runners.splice(0).forEach((runner) => runner.stop())
  jest.restoreAllMocks()
  jest.useRealTimers()
  authStore.setState(defaultInitState)
  await closeDb()
  await deleteDB(DB_NAME)
})

describe('lib/sync/transactions-sync: push', () => {
  it('mengirim hanya field kontrak, menaruh baris server di cermin, lalu membuang operasi yang di-ack', async () => {
    const operation = await enqueueCreate('tx-1', { note: 'makan siang' })

    await newRunner().run()

    expect(server.batches).toEqual([
      [
        {
          clientId: operation.clientId,
          id: 'tx-1',
          baseVersion: null,
          data: makeTransactionInput({ note: 'makan siang' }),
        },
      ],
    ])
    expect(await mirror()).toMatchObject([
      { id: 'tx-1', version: 1, clientId: operation.clientId },
    ])
    expect(await outboxRows()).toEqual([])
  })

  it('tidak membocorkan field di luar kontrak ke server (whitelistValidation)', async () => {
    const operation = await enqueueCreate('tx-1')
    const db = await getDb()

    // Mis. sisa `TransactionDto` yang ikut tersalin ke payload edit.
    await db.put('outbox', {
      ...operation,
      data: { ...operation.data, version: 3, id: 'tx-1', deletedAt: null },
    } as unknown as typeof operation)
    await newRunner().run()

    const sent = server.batches.at(0)?.at(0)

    expect(sent && 'data' in sent ? Object.keys(sent.data) : null).toEqual([
      'type',
      'source',
      'accountId',
      'toAccountId',
      'categoryId',
      'amount',
      'occurredOn',
      'occurredAt',
      'note',
    ])
  })

  it('mengirim operasi hapus tanpa data', async () => {
    server.writeExternal('tx-1')
    await newRunner().run()
    const operation = await enqueue({
      entity: 'transaction',
      id: 'tx-1',
      baseVersion: 1,
      deleted: true,
    })

    await newRunner().run()

    expect(server.batches.at(-1)).toEqual([
      {
        clientId: operation.clientId,
        id: 'tx-1',
        baseVersion: 1,
        deleted: true,
      },
    ])
    expect(await mirror()).toMatchObject([
      { id: 'tx-1', version: 2, deletedAt: expect.any(String) },
    ])
  })

  it('urutan kirim = urutan antre, termasuk lintas batch, dan batch tidak melebihi 100', async () => {
    const ids = Array.from({ length: 120 }, (_, index) => `tx-${index}`)

    for (const id of ids) await enqueueCreate(id)

    await newRunner().run()

    expect(server.batches.every((batch) => batch.length <= 100)).toBe(true)
    expect(server.batches.length).toBeGreaterThan(1)
    expect(server.batches.flat().map((operation) => operation.id)).toEqual(ids)
    expect(await outboxRows()).toEqual([])
    expect(await mirror()).toHaveLength(120)
  })

  it('buat lalu edit id yang sama dalam satu batch diterapkan berurutan', async () => {
    await enqueueCreate('tx-1', { amount: 10_000 })
    await enqueueUpdate('tx-1', 1, { amount: 25_000 })

    await newRunner().run()

    expect(await mirror()).toMatchObject([
      { id: 'tx-1', version: 2, amount: 25_000 },
    ])
    expect(await outboxRows()).toEqual([])
  })

  it('push parsial: yang dibalas di-ack, sisanya kembali pending dan dibalas duplicate', async () => {
    const first = await enqueueCreate('tx-1')
    const second = await enqueueCreate('tx-2')
    const third = await enqueueCreate('tx-3')
    const runner = newRunner()

    server.truncateTo = 1
    await runner.run()

    // Hanya tx-1 yang dibalas: cermin dan antrean mengikuti itu, bukan hasil di server.
    expect((await mirror()).map((row) => row.id)).toEqual(['tx-1'])
    expect((await outboxRows()).map((row) => [row.id, row.status])).toEqual([
      ['tx-2', 'pending'],
      ['tx-3', 'pending'],
    ])
    expect((await outboxRows())[0]?.lastError).toBe(
      'Server tidak membalas status operasi.',
    )
    expect(runner.getRetryDelay()).toBe(1_000)

    await runner.run()

    // Putaran ulang hanya mengirim yang tersisa; server membalas `duplicate`.
    expect(server.batches[1]?.map((operation) => operation.clientId)).toEqual([
      second.clientId,
      third.clientId,
    ])
    expect(server.batches[1]).not.toContainEqual(
      expect.objectContaining({ clientId: first.clientId }),
    )
    expect((await mirror()).map((row) => row.id).sort()).toEqual([
      'tx-1',
      'tx-2',
      'tx-3',
    ])
    expect(await outboxRows()).toEqual([])
    expect(server.rows.size).toBe(3)
  })

  it('respons hilang setelah server memproses: kirim ulang dibalas duplicate, tanpa baris ganda', async () => {
    const operation = await enqueueCreate('tx-1')
    const runner = newRunner()

    server.loseResponses = 1
    await runner.run()

    expect(server.rows.size).toBe(1)
    expect(await mirror()).toEqual([])
    expect(await outboxRows()).toMatchObject([
      { clientId: operation.clientId, status: 'pending', attempts: 1 },
    ])

    await runner.run()

    expect(server.rows.size).toBe(1)
    expect(server.rows.get('tx-1')?.version).toBe(1)
    expect(await mirror()).toMatchObject([{ id: 'tx-1', version: 1 }])
    expect(await outboxRows()).toEqual([])
  })

  it('operasi sending yatim (tab ditutup di tengah push) dikirim ulang dan tidak dobel', async () => {
    const operation = await enqueueCreate('tx-1')

    server.loseResponses = 1
    await newRunner().run()
    // Tab mati setelah mengklaim kirim ulang: operasi tertinggal `sending`.
    await markSending([operation.clientId])
    expect((await outboxRows())[0]?.status).toBe('sending')

    await newRunner().run()

    expect(server.batches).toHaveLength(2)
    expect(server.rows.size).toBe(1)
    expect(await mirror()).toMatchObject([{ id: 'tx-1', version: 1 }])
    expect(await outboxRows()).toEqual([])
  })

  it('operasi sending yatim yang tidak pernah sampai ke server dibuat sekali', async () => {
    const operation = await enqueueCreate('tx-1')

    await markSending([operation.clientId])
    await newRunner().run()

    expect(server.batches).toHaveLength(1)
    expect(server.rows.get('tx-1')?.version).toBe(1)
    expect(await outboxRows()).toEqual([])
  })

  it('operasi ditolak tidak memblokir antrean dan alasannya disimpan', async () => {
    const bad = await enqueueCreate('tx-bad', { amount: 0 })

    await enqueueCreate('tx-good')
    await newRunner().run()

    expect(server.rows.has('tx-good')).toBe(true)
    expect(await outboxRows()).toMatchObject([
      { clientId: bad.clientId, status: 'rejected' },
    ])
    expect(await listNeedsAttention()).toHaveLength(1)
    expect((await outboxRows())[0]?.lastError).toEqual(expect.any(String))
    // Ditolak tidak dikirim ulang terus-menerus.
    await newRunner().run()
    expect(server.batches).toHaveLength(1)
  })

  it('konflik: server menang di cermin, operasi menunggu pengguna dan tidak dikirim ulang', async () => {
    server.writeExternal('tx-1', { amount: 1_000 })
    await newRunner().run()
    await enqueueUpdate('tx-1', 1, { amount: 9_000 })
    // Perangkat lain mengedit lebih dulu.
    server.writeExternal('tx-1', { amount: 5_000 })

    await newRunner().run()

    expect(await mirror()).toMatchObject([
      { id: 'tx-1', version: 2, amount: 5_000 },
    ])
    expect(await outboxRows()).toMatchObject([
      { id: 'tx-1', status: 'conflict' },
    ])

    const batches = server.batches.length

    await newRunner().run()
    expect(server.batches).toHaveLength(batches)
  })

  it('hapus menang: edit atas baris yang sudah dihapus menjadi konflik dan tombstone masuk cermin', async () => {
    server.writeExternal('tx-1')
    await newRunner().run()
    await enqueueUpdate('tx-1', 1, { amount: 9_000 })
    server.writeExternal('tx-1', { deletedAt: '2026-12-21T04:00:00.000Z' })

    await newRunner().run()

    expect(await mirror()).toMatchObject([
      { id: 'tx-1', version: 2, deletedAt: '2026-12-21T04:00:00.000Z' },
    ])
    expect(await outboxRows()).toMatchObject([{ status: 'conflict' }])
  })

  it('balasan untuk clientId yang tidak dikirim diabaikan', async () => {
    const stray = await enqueueCreate('tx-stray')
    const db = await getDb()

    // Operasi lain yang tidak ikut batch ini (menunggu tindakan pengguna).
    await db.put('outbox', { ...stray, status: 'conflict' })
    await enqueueCreate('tx-1')
    wrapAdapter(async (inner, config) => {
      const response = await inner(config)

      if (config.method !== 'post') return response

      const data = response.data as { data: SyncResultDto[] }

      data.data.push({
        clientId: stray.clientId,
        id: 'tx-stray',
        status: 'created',
        transaction: makeTransaction({ id: 'tx-stray' }),
        errors: null,
      })

      return response
    })

    await newRunner().run()

    expect((await mirror()).map((row) => row.id)).toEqual(['tx-1'])
    expect(await outboxRows()).toMatchObject([
      { clientId: stray.clientId, status: 'conflict' },
    ])
  })

  it('gagal 5xx: operasi tetap ada, backoff dijadwalkan, lastSyncedAt tidak diisi', async () => {
    await enqueueCreate('tx-1')
    const runner = newRunner()

    server.failNext = 1
    await runner.run()

    expect(runner.getRetryDelay()).toBe(1_000)
    expect(await outboxRows()).toMatchObject([
      { status: 'pending', attempts: 1 },
    ])
    expect(await kvGet(SYNC_LAST_SYNCED_KEY)).toBeUndefined()
  })
})

describe('lib/sync/transactions-sync: sesi', () => {
  let toSignIn: jest.SpyInstance
  let refreshCalls: number
  let refreshReply: 'ok' | 'rejected'

  beforeEach(() => {
    refreshCalls = 0
    refreshReply = 'ok'
    toSignIn = jest
      .spyOn(navigation, 'toSignIn')
      .mockImplementation(() => undefined)
    authHttp.defaults.adapter = async (config) => {
      refreshCalls += 1

      if (refreshReply === 'rejected') {
        throw httpError(config, 401, ['refreshTokenInvalid'])
      }

      return ok(config, { data: makeSession('access-baru') })
    }
  })

  it('token kedaluwarsa setelah 24 jam: interceptor refresh lalu push dan pull berhasil', async () => {
    const everythingButDate = [
      'hrtime',
      'nextTick',
      'performance',
      'queueMicrotask',
      'requestAnimationFrame',
      'cancelAnimationFrame',
      'requestIdleCallback',
      'cancelIdleCallback',
      'setImmediate',
      'clearImmediate',
      'setInterval',
      'clearInterval',
      'setTimeout',
      'clearTimeout',
    ] as const

    jest.useFakeTimers({
      now: new Date('2026-12-21T03:00:00Z'),
      doNotFake: [...everythingButDate],
    })
    await enqueueCreate('tx-1')
    // Aplikasi terbuka semalaman: token 15 menit sudah lama mati di server.
    jest.setSystemTime(new Date('2026-12-22T03:00:00Z'))
    server.validToken = 'access-baru'
    server.writeExternal('tx-2')

    await newRunner().run()

    expect(refreshCalls).toBe(1)
    expect(authStore.getState().accessToken).toBe('access-baru')
    expect(toSignIn).not.toHaveBeenCalled()
    expect((await mirror()).map((row) => row.id).sort()).toEqual([
      'tx-1',
      'tx-2',
    ])
    expect(await outboxRows()).toEqual([])
    expect(server.rows.get('tx-1')?.version).toBe(1)
  })

  it('refresh ditolak: operasi tidak hilang, tidak ada data tertulis, sinkron berhenti', async () => {
    refreshReply = 'rejected'
    server.validToken = 'access-baru'
    const operation = await enqueueCreate('tx-1')
    const runner = newRunner()

    await runner.run()

    expect(authStore.getState().status).toBe('anonymous')
    expect(await outboxRows()).toMatchObject([
      { clientId: operation.clientId, status: 'pending' },
    ])
    expect(await mirror()).toEqual([])
    expect(server.batches).toEqual([])

    // Backoff jatuh saat sesi sudah berakhir: tidak ada request lagi.
    await runner.run()
    expect(refreshCalls).toBe(1)
  })

  it('tidak berjalan sebelum status authenticated (buka offline, D-18)', async () => {
    authStore.setState({ ...defaultInitState, status: 'offline' })
    await enqueueCreate('tx-1')

    await newRunner().run()

    expect(server.batches).toEqual([])
    expect(server.pulls).toEqual([])
  })

  it('keluar saat push berjalan: balasan dibuang dan tidak menulis ke IndexedDB', async () => {
    await enqueueCreate('tx-1')
    wrapAdapter(async (inner, config) => {
      const response = await inner(config)

      authStore.getState().clear('anonymous')

      return response
    })

    await newRunner().run()

    expect(await mirror()).toEqual([])
    expect(await kvGet(SYNC_CURSOR_KEY)).toBeUndefined()
  })

  it('ganti pengguna saat pull berjalan: baris pengguna lama tidak masuk cermin', async () => {
    server.writeExternal('tx-1')
    wrapAdapter(async (inner, config) => {
      const response = await inner(config)

      authStore
        .getState()
        .setSession(makeSession('access', { id: 'user-lain' }))

      return response
    })

    await newRunner().run()

    expect(await mirror()).toEqual([])
    expect(await kvGet(SYNC_CURSOR_KEY)).toBeUndefined()
    expect(await kvGet(SYNC_INITIAL_PULLED_KEY)).toBeUndefined()
  })
})

describe('lib/sync/transactions-sync: pull', () => {
  it('menarik berhalaman sampai hasMore false; kursor dan initialPulled tersimpan', async () => {
    for (let index = 0; index < 250; index++)
      server.writeExternal(`tx-${index}`)

    await newRunner().run()

    expect(server.pulls.map((pull) => pull.cursor)).toEqual([undefined, '200'])
    expect(await mirror()).toHaveLength(250)
    expect(await kvGet(SYNC_CURSOR_KEY)).toBe('250')
    expect(await kvGet(SYNC_INITIAL_PULLED_KEY)).toBe(true)
  })

  it('putaran berikutnya melanjutkan dari kursor dan hanya mengambil yang baru', async () => {
    server.writeExternal('tx-1')
    const runner = newRunner()

    await runner.run()
    server.writeExternal('tx-1', { amount: 7_000 })
    server.writeExternal('tx-2')
    await runner.run()

    expect(server.pulls.map((pull) => pull.cursor)).toEqual([undefined, '1'])
    expect(await mirror()).toMatchObject([
      { id: 'tx-1', version: 2, amount: 7_000 },
      { id: 'tx-2', version: 1 },
    ])
    expect(await kvGet(SYNC_CURSOR_KEY)).toBe('3')
  })

  it('pull berjalan setelah push dalam putaran yang sama, bahkan saat outbox kosong', async () => {
    const log: string[] = []

    wrapAdapter((inner, config) => {
      log.push(String(config.method))

      return inner(config)
    })
    await newRunner().run()
    await enqueueCreate('tx-1')
    await newRunner().run()

    expect(log).toEqual(['get', 'post', 'get'])
  })

  it('kegagalan di halaman kedua tidak melewatkan baris; putaran ulang lanjut dari kursor halaman pertama', async () => {
    for (let index = 0; index < 250; index++)
      server.writeExternal(`tx-${index}`)

    let gets = 0

    wrapAdapter((inner, config) => {
      gets += 1

      if (gets === 2) throw httpError(config, 503)

      return inner(config)
    })
    const runner = newRunner()

    await runner.run()

    expect(await mirror()).toHaveLength(200)
    expect(await kvGet(SYNC_CURSOR_KEY)).toBe('200')
    expect(await kvGet(SYNC_INITIAL_PULLED_KEY)).toBeUndefined()
    expect(await kvGet(SYNC_LAST_SYNCED_KEY)).toBeUndefined()

    await runner.run()

    // Halaman kedua yang gagal tidak sampai ke server; ulangannya dari '200'.
    expect(server.pulls.map((pull) => pull.cursor)).toEqual([undefined, '200'])
    expect(await mirror()).toHaveLength(250)
    expect(await kvGet(SYNC_INITIAL_PULLED_KEY)).toBe(true)
    expect(await kvGet(SYNC_LAST_SYNCED_KEY)).toEqual(expect.any(String))
  })

  it('kursor tidak maju bila baris halaman gagal ditulis ke cermin', async () => {
    for (let index = 0; index < 250; index++) {
      server.writeExternal(`tx-${index}`)
    }

    let gets = 0

    wrapAdapter(async (inner, config) => {
      const response = await inner(config)

      gets += 1

      if (gets === 2) {
        // Baris tanpa kunci: IndexedDB menolak seluruh tulisan halaman ini.
        const page = response.data as { data: Array<{ id?: string }> }

        page.data[0] = {}
      }

      return response
    })

    await newRunner().run()

    expect(await mirror()).toHaveLength(200)
    expect(await kvGet(SYNC_CURSOR_KEY)).toBe('200')
    expect(await kvGet(SYNC_INITIAL_PULLED_KEY)).toBeUndefined()
  })

  it('kursor rusak (cursorInvalid) dibuang dan tarikan diulang dari awal satu kali', async () => {
    server.writeExternal('tx-1')
    server.writeExternal('tx-2')
    await kvSet(SYNC_CURSOR_KEY, 'rusak')
    await kvSet(SYNC_INITIAL_PULLED_KEY, true)
    server.invalidCursors.add('rusak')

    await newRunner().run()

    expect(server.pulls.map((pull) => pull.cursor)).toEqual([
      'rusak',
      undefined,
    ])
    expect(await mirror()).toHaveLength(2)
    expect(await kvGet(SYNC_CURSOR_KEY)).toBe('2')
    expect(await kvGet(SYNC_INITIAL_PULLED_KEY)).toBe(true)
  })

  it('cursorInvalid berulang tidak membuat putaran tanpa akhir', async () => {
    await kvSet(SYNC_CURSOR_KEY, 'rusak')
    wrapAdapter((_inner, config) => {
      throw httpError(config, 400, ['cursorInvalid'])
    })
    const runner = newRunner()

    await runner.run()

    expect(runner.getRetryDelay()).toBe(1_000)
    expect(await kvGet(SYNC_CURSOR_KEY)).toBeUndefined()
  })

  it('baris pull yang lebih lama dari cermin tidak menimpanya', async () => {
    const db = await getDb()

    await db.put(
      'transactions',
      makeTransaction({ id: 'tx-1', version: 3, amount: 3_000 }),
    )
    server.writeExternal('tx-1', { amount: 2_000 })

    await newRunner().run()

    expect(await mirror()).toMatchObject([
      { id: 'tx-1', version: 3, amount: 3_000 },
    ])
  })

  it('mencatat lastSyncedAt hanya setelah push dan pull selesai', async () => {
    await newRunner().run()

    expect(await kvGet(SYNC_LAST_SYNCED_KEY)).toEqual(expect.any(String))
  })
})
