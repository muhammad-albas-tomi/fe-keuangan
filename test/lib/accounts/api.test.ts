import '../db/structured-clone'
import 'fake-indexeddb/auto'
import { deleteDB } from 'idb'

import {
  createAccount,
  deleteAccount,
  fetchAccounts,
  sortAccounts,
  updateAccount,
} from '#/lib/accounts/api'
import { closeDb } from '#/lib/db/database'
import { DB_NAME } from '#/lib/db/schema'
import { getAll, replaceAll } from '#/lib/db/stores'

import { apiError, makeAccount, networkApiError } from './fixtures'

const mockApi = {
  get: jest.fn(),
  post: jest.fn(),
  patch: jest.fn(),
  delete: jest.fn(),
}

jest.mock('#/lib/axios', () => ({
  api: {
    get: (...args: Array<unknown>) => mockApi.get(...args),
    post: (...args: Array<unknown>) => mockApi.post(...args),
    patch: (...args: Array<unknown>) => mockApi.patch(...args),
    delete: (...args: Array<unknown>) => mockApi.delete(...args),
  },
}))

const first = makeAccount({ id: 'a', name: 'Dompet' })
const second = makeAccount({
  id: 'b',
  name: 'BCA',
  type: 'bank',
  createdAt: '2026-12-22T03:00:00.000Z',
})

afterEach(async () => {
  jest.restoreAllMocks()
  mockApi.get.mockReset()
  mockApi.post.mockReset()
  mockApi.patch.mockReset()
  mockApi.delete.mockReset()
  await closeDb()
  await deleteDB(DB_NAME)
})

describe('sortAccounts', () => {
  it('tertua dulu, seri diurutkan nama, tanpa mengubah input', () => {
    const sameTime = makeAccount({ id: 'c', name: 'Akun A' })
    const input = [second, first, sameTime]

    expect(sortAccounts(input).map(({ id }) => id)).toEqual(['c', 'a', 'b'])
    expect(input.map(({ id }) => id)).toEqual(['b', 'a', 'c'])
  })
})

describe('fetchAccounts', () => {
  it('mengambil semua akun sekaligus dan mengganti cache IndexedDB', async () => {
    await replaceAll('accounts', [makeAccount({ id: 'lama' })])
    mockApi.get.mockResolvedValue({ data: { data: [second, first] } })

    const snapshot = await fetchAccounts()

    expect(mockApi.get).toHaveBeenCalledWith('/accounts', {
      params: { status: 'all', isPaginate: false, orderBy: 'createdAt:ASC' },
      signal: undefined,
    })
    expect(snapshot).toEqual({ accounts: [first, second], source: 'network' })
    expect((await getAll('accounts')).map(({ id }) => id).sort()).toEqual([
      'a',
      'b',
    ])
  })

  it('offline: membaca cache tanpa memanggil API', async () => {
    jest.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    await replaceAll('accounts', [second, first])

    expect(await fetchAccounts()).toEqual({
      accounts: [first, second],
      source: 'cache',
    })
    expect(mockApi.get).not.toHaveBeenCalled()
  })

  it('server tak terjangkau (network_error): jatuh ke cache', async () => {
    await replaceAll('accounts', [first])
    mockApi.get.mockRejectedValue(networkApiError())

    expect(await fetchAccounts()).toEqual({
      accounts: [first],
      source: 'cache',
    })
  })

  it('error terstruktur dari server dilempar, bukan diganti cache', async () => {
    await replaceAll('accounts', [first])
    const error = apiError(400, [{ code: 'isIn', attr: 'status' }])

    mockApi.get.mockRejectedValue(error)

    await expect(fetchAccounts()).rejects.toBe(error)
  })
})

describe('deleteAccount', () => {
  it('memanggil DELETE /accounts/:id dan tidak membaca isi (204)', async () => {
    mockApi.delete.mockResolvedValue({ status: 204, data: '' })

    await expect(deleteAccount('a')).resolves.toBeUndefined()
    expect(mockApi.delete).toHaveBeenCalledWith('/accounts/a')
  })

  it('409 accountHasTransactions dilempar apa adanya', async () => {
    const error = apiError(409, [{ code: 'accountHasTransactions' }])

    mockApi.delete.mockRejectedValue(error)

    await expect(deleteAccount('a')).rejects.toBe(error)
  })
})

describe('createAccount / updateAccount', () => {
  it('membuka envelope {data} dan mengirim body apa adanya', async () => {
    mockApi.post.mockResolvedValue({ data: { data: first } })
    mockApi.patch.mockResolvedValue({ data: { data: second } })

    const input = {
      name: 'Dompet',
      type: 'cash',
      openingBalance: 50_000,
      icon: 'wallet',
    } as const

    expect(await createAccount(input)).toEqual(first)
    expect(mockApi.post).toHaveBeenCalledWith('/accounts', input)
    expect(await updateAccount('b', { archived: true })).toEqual(second)
    expect(mockApi.patch).toHaveBeenCalledWith('/accounts/b', {
      archived: true,
    })
  })
})
