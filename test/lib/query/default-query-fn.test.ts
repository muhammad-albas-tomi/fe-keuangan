import { defaultQueryFn } from '#/lib/query/default-query-fn'

const mockGet = jest.fn()

jest.mock('#/lib/axios', () => ({
  api: { get: (...args: unknown[]) => mockGet(...args) },
}))

describe('lib/query/default-query-fn', () => {
  beforeEach(() => {
    mockGet.mockReset()
  })

  it('membangun URL dengan query params dan mengembalikan response.data', async () => {
    mockGet.mockResolvedValueOnce({ data: { data: [], meta: {} } })

    const result = await defaultQueryFn({
      queryKey: [['api', 'users', { page: 2, limit: 10, search: 'budi' }]],
      signal: undefined,
      meta: undefined,
    } as never)

    expect(mockGet).toHaveBeenCalledWith('users?page=2&limit=10&search=budi', {
      signal: undefined,
    })
    expect(result).toEqual({ data: [], meta: {} })
  })

  it('tanpa params memanggil endpoint polos', async () => {
    mockGet.mockResolvedValueOnce({ data: 'payload' })

    await defaultQueryFn({
      queryKey: [['api', 'users']],
      signal: undefined,
      meta: undefined,
    } as never)

    expect(mockGet).toHaveBeenCalledWith('users', { signal: undefined })
  })

  it('melewati nilai null/undefined dan menguraikan array jadi repeated params', async () => {
    mockGet.mockResolvedValueOnce({ data: null })

    await defaultQueryFn({
      queryKey: [
        [
          'api',
          'users',
          {
            ids: [1, 2],
            kosong: null,
            hilang: undefined,
            flag: true,
          },
        ],
      ],
      signal: undefined,
      meta: undefined,
    } as never)

    const url = mockGet.mock.calls[0][0] as string

    expect(url).toContain('ids=1&ids=2')
    expect(url).toContain('flag=true')
    expect(url).not.toContain('kosong')
    expect(url).not.toContain('hilang')
  })

  it('melempar error untuk instance tidak dikenal', async () => {
    await expect(
      defaultQueryFn({
        queryKey: [['cdn', 'assets']],
        signal: undefined,
        meta: undefined,
      } as never),
    ).rejects.toThrow('Unknown query instance: cdn')
  })

  it('melempar error untuk bentuk queryKey di luar konvensi', async () => {
    await expect(
      defaultQueryFn({
        queryKey: ['bukan-nested'],
        signal: undefined,
        meta: undefined,
      } as never),
    ).rejects.toThrow(/Use a specific query function/)

    await expect(
      defaultQueryFn({
        queryKey: [['api', 'users', { a: 1 }, 'ekstra']],
        signal: undefined,
        meta: undefined,
      } as never),
    ).rejects.toThrow(/Use a specific query function/)
  })
})
