import { getQueryClient } from '#/lib/query'
import { defaultQueryFn } from '#/lib/query/default-query-fn'

describe('lib/query', () => {
  it('getQueryClient mengembalikan singleton dengan default queryFn e-boss', () => {
    const client = getQueryClient()

    expect(getQueryClient()).toBe(client)
    expect(client.getDefaultOptions().queries?.queryFn).toBe(defaultQueryFn)
    expect(client.getDefaultOptions().queries?.staleTime).toBe(1000 * 60 * 5)
    expect(client.getDefaultOptions().queries?.refetchOnWindowFocus).toBe(false)
    expect(client.getDefaultOptions().queries?.refetchOnMount).toBe(false)
  })
})
