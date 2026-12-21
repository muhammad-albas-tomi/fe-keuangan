import './../db/structured-clone'
import 'fake-indexeddb/auto'
import { deleteDB } from 'idb'

import {
  createCategory,
  loadCategories,
  setCategoryArchived,
  updateCategory,
} from '#/lib/categories/api'
import { closeDb } from '#/lib/db/database'
import { DB_NAME } from '#/lib/db/schema'
import { getAll, put } from '#/lib/db/stores'

import {
  httpError,
  item,
  list,
  makeCategory,
  networkError,
  requests,
  serve,
} from './fixtures'

describe('lib/categories/api', () => {
  afterEach(async () => {
    await closeDb()
    await deleteDB(DB_NAME)
  })

  describe('loadCategories', () => {
    it('meminta semua status tanpa paginasi dan menimpa cache IndexedDB', async () => {
      const fresh = [makeCategory({ id: 'baru' })]

      await put('categories', makeCategory({ id: 'basi' }))
      serve({ 'GET /categories': (config) => list(config, fresh) })

      await expect(loadCategories()).resolves.toEqual({
        categories: fresh,
        source: 'server',
      })
      expect(requests[0].params).toEqual({ status: 'all', isPaginate: false })
      expect(await getAll('categories')).toEqual(fresh)
    })

    it('jaringan gagal: memakai isi cache IndexedDB sebagai sumber cache', async () => {
      const cached = makeCategory({ id: 'lokal' })

      await put('categories', cached)
      serve({ 'GET /categories': (config) => networkError(config) })

      await expect(loadCategories()).resolves.toEqual({
        categories: [cached],
        source: 'cache',
      })
    })

    it('jaringan gagal dan cache kosong: error diteruskan', async () => {
      serve({ 'GET /categories': (config) => networkError(config) })

      await expect(loadCategories()).rejects.toMatchObject({
        type: 'network_error',
      })
    })

    it('error server (bukan jaringan) tidak jatuh ke cache', async () => {
      await put('categories', makeCategory())
      serve({ 'GET /categories': (config) => httpError(config, 500) })

      await expect(loadCategories()).rejects.toMatchObject({ status: 500 })
      expect(await getAll('categories')).toHaveLength(1)
    })
  })

  describe('mutasi', () => {
    it('createCategory: POST body kontrak dan mengembalikan data', async () => {
      const created = makeCategory({ monthlyLimit: 300_000 })

      serve({ 'POST /categories': (config) => item(config, created) })

      const input = {
        name: 'Makan',
        kind: 'flexible',
        monthlyLimit: 300_000,
      } as const

      await expect(createCategory(input)).resolves.toEqual(created)
      expect(JSON.parse(requests[0].data as string)).toEqual(input)
    })

    it('updateCategory dan setCategoryArchived: PATCH hanya field yang dikirim', async () => {
      const updated = makeCategory({ id: 'x', name: 'Baru' })

      serve({ 'PATCH /categories/x': (config) => item(config, updated) })

      await expect(updateCategory('x', { name: 'Baru' })).resolves.toEqual(
        updated,
      )
      await setCategoryArchived('x', true)

      expect(JSON.parse(requests[0].data as string)).toEqual({ name: 'Baru' })
      expect(JSON.parse(requests[1].data as string)).toEqual({ archived: true })
    })

    it('409 categoryNameTaken muncul sebagai ApiError konflik', async () => {
      serve({
        'POST /categories': (config) =>
          httpError(config, 409, ['categoryNameTaken']),
      })

      await expect(
        createCategory({ name: 'Makan', kind: 'fixed', monthlyLimit: null }),
      ).rejects.toMatchObject({ status: 409 })
    })
  })
})
