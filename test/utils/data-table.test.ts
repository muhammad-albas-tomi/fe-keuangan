import { defaultLimitOptions, defaultParams } from '#/utils/core/data-table'

describe('utils/core/data-table', () => {
  it('defaultParams mengikuti konvensi BE (orderBy id:DESC)', () => {
    expect(defaultParams).toEqual({
      page: 1,
      limit: 10,
      orderBy: 'id:DESC',
      search: '',
    })
  })

  it('defaultLimitOptions berisi pilihan 5-100', () => {
    expect(defaultLimitOptions).toEqual([5, 10, 20, 50, 100])
  })
})
