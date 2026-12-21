import type { AccountInput } from '#/lib/accounts/api'
import {
  ACCOUNT_SUGGESTIONS,
  newAccountRow,
  rowsFromAccounts,
  saveAccountRows,
  toggleAccountSuggestion,
  validateAccountRows,
} from '#/lib/onboarding/accounts'

import { apiError, makeAccount } from '../accounts/fixtures'

const [cash] = ACCOUNT_SUGGESTIONS

describe('rowsFromAccounts', () => {
  it('hanya akun aktif', () => {
    const rows = rowsFromAccounts([
      makeAccount(),
      makeAccount({ id: 'old', archivedAt: '2026-12-22T00:00:00.000Z' }),
    ])

    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ name: 'Dompet', openingBalance: 50_000 })
  })
})

describe('toggleAccountSuggestion', () => {
  it('mencentang menambah baris, mencabut membuangnya bila belum tersimpan', () => {
    const added = toggleAccountSuggestion([], cash)

    expect(added).toHaveLength(1)
    expect(added[0]).toMatchObject({
      name: 'Tunai',
      type: 'cash',
      source: null,
    })
    expect(toggleAccountSuggestion(added, cash)).toEqual([])
  })

  it('akun yang sudah tersimpan tidak bisa dibuang dari saran (nama cocok tanpa pandang huruf)', () => {
    const rows = rowsFromAccounts([makeAccount({ name: 'tunai' })])

    expect(toggleAccountSuggestion(rows, cash)).toEqual(rows)
  })
})

describe('validateAccountRows', () => {
  it('saldo awal kosong ditolak per baris, baris lain tidak terpengaruh', () => {
    const good = newAccountRow({ name: 'Tunai', openingBalance: 0 })
    const bad = newAccountRow({ name: 'Bank', type: 'bank' })
    const result = validateAccountRows([good, bad])

    expect(result.ok).toBe(false)
    expect(!result.ok && Object.keys(result.errors)).toEqual([bad.key])
  })

  it('nama ganda di daftar ditolak pada baris kedua', () => {
    const first = newAccountRow({ name: 'Tunai', openingBalance: 1 })
    const second = newAccountRow({ name: ' tunai ', openingBalance: 2 })
    const result = validateAccountRows([first, second])

    expect(result.ok).toBe(false)
    expect(!result.ok && result.errors[second.key].name).toMatch(
      /sudah dipakai/,
    )
    expect(!result.ok && result.errors[first.key]).toBeUndefined()
  })

  it('akun baru memakai ikon bawaan tipe; akun lama mempertahankan ikonnya', () => {
    const fresh = newAccountRow({
      name: 'Bank',
      type: 'bank',
      openingBalance: 5,
    })
    const [existing] = rowsFromAccounts([makeAccount({ icon: 'piggy' })])
    const result = validateAccountRows([fresh, existing])

    expect(result.ok).toBe(true)
    expect(result.ok && result.entries.map(({ input }) => input.icon)).toEqual([
      'bank',
      'piggy',
    ])
  })
})

describe('saveAccountRows', () => {
  const makeEntries = () => {
    const rows = [
      newAccountRow({ name: 'Tunai', openingBalance: 10 }),
      newAccountRow({ name: 'Bank', type: 'bank', openingBalance: 20 }),
    ]
    const result = validateAccountRows(rows)

    if (!result.ok) throw new Error('fixture tidak valid')

    return result.entries
  }

  it('baris gagal dilaporkan, baris lain tersimpan; mengulang tidak membuat akun ganda', async () => {
    const entries = makeEntries()
    const create = jest
      .fn()
      .mockImplementationOnce(async (input: AccountInput) =>
        makeAccount({ id: 'a1', ...input }),
      )
      .mockRejectedValueOnce(apiError(409, [{ code: 'accountNameTaken' }]))
      .mockImplementationOnce(async (input: AccountInput) =>
        makeAccount({ id: 'a2', ...input }),
      )
    const update = jest.fn()

    const first = await saveAccountRows(entries, { create, update })

    expect(first.rows[0].source?.id).toBe('a1')
    expect(first.rows[1].source).toBeNull()
    expect(Object.keys(first.errors)).toEqual([entries[1].row.key])

    const retry = validateAccountRows(first.rows)

    if (!retry.ok) throw new Error('fixture tidak valid')

    const second = await saveAccountRows(retry.entries, { create, update })

    expect(create).toHaveBeenCalledTimes(3)
    expect(update).not.toHaveBeenCalled()
    expect(second.errors).toEqual({})
    expect(second.rows.map((row) => row.source?.id)).toEqual(['a1', 'a2'])
  })

  it('akun lama hanya di-PATCH bila ada yang berubah', async () => {
    const [unchanged, changed] = rowsFromAccounts([
      makeAccount(),
      makeAccount({ id: 'acc-2', name: 'BCA', type: 'bank' }),
    ])
    const result = validateAccountRows([
      unchanged,
      { ...changed, openingBalance: 99 },
    ])

    if (!result.ok) throw new Error('fixture tidak valid')

    const create = jest.fn()
    const update = jest.fn(async (id: string) => makeAccount({ id }))

    await saveAccountRows(result.entries, { create, update })

    expect(create).not.toHaveBeenCalled()
    expect(update).toHaveBeenCalledTimes(1)
    expect(update).toHaveBeenCalledWith('acc-2', { openingBalance: 99 })
  })
})
