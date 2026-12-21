import {
  FIXED_ITEMS_MAX,
  fixedSuggestions,
  newFixedItemDraft,
  sumFixedItems,
  toFixedItemDrafts,
  toggleSuggestion,
  validateFixedItems,
} from '#/components/budget/fixed-items'
import type { CategoryDto } from '#/types/api/category'

function category(partial: Partial<CategoryDto>): CategoryDto {
  return {
    id: 'c1',
    name: 'Sewa',
    kind: 'fixed',
    monthlyLimit: null,
    archivedAt: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...partial,
  }
}

describe('fixedSuggestions', () => {
  it('hanya kategori tetap yang aktif', () => {
    const result = fixedSuggestions([
      category({ id: 'a', name: 'Sewa' }),
      category({ id: 'b', name: 'Makan', kind: 'flexible' }),
      category({ id: 'c', name: 'Lama', archivedAt: '2026-01-02T00:00:00Z' }),
    ])

    expect(result.map((item) => item.id)).toEqual(['a'])
  })
})

describe('toggleSuggestion', () => {
  it('menambah baris berkategori lalu membuangnya saat dicabut', () => {
    const added = toggleSuggestion([], { id: 'a', name: 'Listrik' })

    expect(added).toHaveLength(1)
    expect(added[0]).toMatchObject({
      name: 'Listrik',
      categoryId: 'a',
      amount: null,
      dueDay: null,
    })

    expect(toggleSuggestion(added, { id: 'a', name: 'Listrik' })).toEqual([])
  })

  it('tidak menyentuh baris lain, termasuk tagihan bebas', () => {
    const free = newFixedItemDraft({ name: 'Arisan', amount: 50_000 })
    const result = toggleSuggestion([free], { id: 'a', name: 'Sewa' })

    expect(result).toHaveLength(2)
    expect(result[0]).toBe(free)
  })
})

describe('toFixedItemDrafts', () => {
  it('membuang id server dan memberi key unik', () => {
    const drafts = toFixedItemDrafts([
      { id: 's1', name: 'Sewa', amount: 1, categoryId: 'a', dueDay: 5 },
      { id: 's2', name: 'Net', amount: 2, categoryId: null, dueDay: null },
    ])

    expect(drafts[0]).not.toHaveProperty('id')
    expect(drafts[0]).toMatchObject({
      name: 'Sewa',
      categoryId: 'a',
      dueDay: 5,
    })
    expect(drafts[0]?.key).not.toBe(drafts[1]?.key)
  })
})

describe('sumFixedItems', () => {
  it('menjumlah nominal terisi dan menganggap kosong 0', () => {
    expect(
      sumFixedItems([
        newFixedItemDraft({ amount: 1_500_000 }),
        newFixedItemDraft({ amount: null }),
        newFixedItemDraft({ amount: 250_000 }),
      ]),
    ).toBe(1_750_000)
  })
})

describe('validateFixedItems', () => {
  it('daftar kosong valid (tanpa tagihan)', () => {
    expect(validateFixedItems([])).toEqual({ ok: true, items: [], total: 0 })
  })

  it('menghasilkan input bersih (nama dipangkas) dan total', () => {
    const result = validateFixedItems([
      newFixedItemDraft({
        name: '  Sewa kos ',
        amount: 1_000_000,
        categoryId: 'a',
        dueDay: 5,
      }),
      newFixedItemDraft({ name: 'Arisan', amount: 50_000 }),
    ])

    expect(result).toEqual({
      ok: true,
      total: 1_050_000,
      items: [
        { name: 'Sewa kos', amount: 1_000_000, categoryId: 'a', dueDay: 5 },
        { name: 'Arisan', amount: 50_000, categoryId: null, dueDay: null },
      ],
    })
  })

  it('menandai error per baris menurut key', () => {
    const bad = newFixedItemDraft({ name: '   ', amount: null })
    const long = newFixedItemDraft({ name: 'x'.repeat(51), amount: 0 })
    const day = newFixedItemDraft({ name: 'Net', amount: 1, dueDay: 32 })
    const good = newFixedItemDraft({ name: 'Ok', amount: 1, dueDay: 31 })
    const result = validateFixedItems([bad, long, day, good])

    expect(result.ok).toBe(false)

    if (result.ok) return

    expect(result.errors.byKey?.[bad.key]).toEqual({
      name: 'Nama tagihan wajib diisi.',
      amount: 'Isi nominal tagihan, minimal Rp 1.',
    })
    expect(result.errors.byKey?.[long.key]?.name).toMatch(/maksimal 50/i)
    expect(result.errors.byKey?.[long.key]?.amount).toBeDefined()
    expect(result.errors.byKey?.[day.key]?.dueDay).toMatch(/1 dan 31/)
    expect(result.errors.byKey?.[good.key]).toBeUndefined()
  })

  it('menolak lebih dari 50 tagihan', () => {
    const items = Array.from({ length: FIXED_ITEMS_MAX + 1 }, () =>
      newFixedItemDraft({ name: 'A', amount: 1 }),
    )
    const result = validateFixedItems(items)

    expect(result).toMatchObject({
      ok: false,
      errors: { form: expect.any(String) },
    })
  })

  it('menolak total yang melewati safe integer', () => {
    const result = validateFixedItems([
      newFixedItemDraft({ name: 'A', amount: Number.MAX_SAFE_INTEGER }),
      newFixedItemDraft({ name: 'B', amount: 10 }),
    ])

    expect(result).toMatchObject({
      ok: false,
      errors: { form: expect.stringMatching(/terlalu besar/i) },
    })
  })
})
