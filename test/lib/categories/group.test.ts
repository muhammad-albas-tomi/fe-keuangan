import { groupCategories, upsertCategory } from '#/lib/categories/group'

import { makeCategory } from './fixtures'

describe('groupCategories', () => {
  const makan = makeCategory({ id: '1', name: 'Makan' })
  const hiburan = makeCategory({ id: '2', name: 'hiburan' })
  const sewa = makeCategory({ id: '3', name: 'Sewa', kind: 'fixed' })
  const lama = makeCategory({
    id: '4',
    name: 'Arisan',
    archivedAt: '2026-12-01T00:00:00.000Z',
  })

  it('memisahkan per kind dan mengurutkan nama tanpa membedakan huruf besar', () => {
    const groups = groupCategories([makan, sewa, hiburan], false)

    expect(groups.flexible.map((c) => c.name)).toEqual(['hiburan', 'Makan'])
    expect(groups.fixed.map((c) => c.name)).toEqual(['Sewa'])
  })

  it('menyembunyikan yang diarsipkan kecuali diminta, lalu menaruhnya di bawah', () => {
    expect(groupCategories([lama, makan], false).flexible).toEqual([makan])
    expect(groupCategories([lama, makan], true).flexible).toEqual([makan, lama])
  })

  it('tidak mengubah array masukan', () => {
    const input = [makan, hiburan]

    groupCategories(input, true)

    expect(input).toEqual([makan, hiburan])
  })
})

describe('upsertCategory', () => {
  it('mengganti kategori ber-id sama dan menambah yang baru', () => {
    const a = makeCategory({ id: 'a', name: 'A' })
    const b = makeCategory({ id: 'b', name: 'B' })
    const a2 = makeCategory({ id: 'a', name: 'A2' })
    const c = makeCategory({ id: 'c', name: 'C' })

    expect(upsertCategory([a, b], a2)).toEqual([a2, b])
    expect(upsertCategory([a, b], c)).toEqual([a, b, c])
  })
})
