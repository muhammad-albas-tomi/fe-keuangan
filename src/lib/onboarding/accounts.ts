import type { AccountInput, AccountPatch } from '#/lib/accounts/api'
import {
  diffAccount,
  toAccountFormErrors,
  validateAccountForm,
} from '#/lib/accounts/form'
import type { AccountFormErrors } from '#/lib/accounts/form'
import { DEFAULT_ICON_BY_TYPE } from '#/lib/accounts/icons'
import type { AccountDto, AccountType } from '#/types/api/account'

/** Satu baris di langkah saldo awal; `key` hanya untuk React dan error per baris. */
export type AccountRow = {
  key: string
  /** Akun yang sudah tersimpan di server; `null` untuk baris baru. */
  source: AccountDto | null
  name: string
  type: AccountType
  /** `null` selama isian kosong. */
  openingBalance: number | null
}

export type AccountSuggestion = { name: string; type: AccountType }

/** Saran akun awal (F02-1 langkah 4). */
export const ACCOUNT_SUGGESTIONS: ReadonlyArray<AccountSuggestion> = [
  { name: 'Tunai', type: 'cash' },
  { name: 'Rekening bank', type: 'bank' },
]

let sequence = 0

export function newAccountRow(
  init: Partial<Omit<AccountRow, 'key'>> = {},
): AccountRow {
  sequence += 1

  return {
    key: `account-row-${sequence}`,
    source: null,
    name: '',
    type: 'cash',
    openingBalance: null,
    ...init,
  }
}

/** Baris awal dari akun aktif yang sudah ada (diarsipkan tidak ditampilkan). */
export function rowsFromAccounts(
  accounts: ReadonlyArray<AccountDto>,
): AccountRow[] {
  return accounts
    .filter((account) => account.archivedAt === null)
    .map((account) =>
      newAccountRow({
        source: account,
        name: account.name,
        type: account.type,
        openingBalance: account.openingBalance,
      }),
    )
}

function sameName(a: string, b: string) {
  return a.trim().toLowerCase() === b.trim().toLowerCase()
}

export function findSuggestionRow(
  rows: ReadonlyArray<AccountRow>,
  suggestion: AccountSuggestion,
): AccountRow | undefined {
  return rows.find((row) => sameName(row.name, suggestion.name))
}

/**
 * Mencentang saran menambah baris baru; mencabutnya membuang barisnya selama
 * belum tersimpan. Akun yang sudah ada tidak dihapus dari sini.
 */
export function toggleAccountSuggestion(
  rows: ReadonlyArray<AccountRow>,
  suggestion: AccountSuggestion,
): AccountRow[] {
  const existing = findSuggestionRow(rows, suggestion)

  if (existing === undefined) {
    return [...rows, newAccountRow({ ...suggestion })]
  }

  return existing.source === null
    ? rows.filter((row) => row !== existing)
    : [...rows]
}

export type AccountRowEntry = { row: AccountRow; input: AccountInput }

export function validateAccountRows(
  rows: ReadonlyArray<AccountRow>,
):
  | { ok: true; entries: AccountRowEntry[] }
  | { ok: false; errors: Record<string, AccountFormErrors> } {
  const errors: Record<string, AccountFormErrors> = {}
  const entries: AccountRowEntry[] = []

  rows.forEach((row, index) => {
    const result = validateAccountForm({
      name: row.name,
      type: row.type,
      openingBalance: row.openingBalance,
      icon: row.source?.icon ?? DEFAULT_ICON_BY_TYPE[row.type],
    })

    if (!result.ok) {
      errors[row.key] = result.errors
    } else if (
      rows.slice(0, index).some((prev) => sameName(prev.name, row.name))
    ) {
      errors[row.key] = { name: 'Nama akun sudah dipakai di daftar ini.' }
    } else {
      entries.push({ row, input: result.input })
    }
  })

  return Object.keys(errors).length > 0
    ? { ok: false, errors }
    : { ok: true, entries }
}

export type SaveAccountRowsDeps = {
  create: (input: AccountInput) => Promise<AccountDto>
  update: (id: string, patch: AccountPatch) => Promise<AccountDto>
}

/**
 * Menyimpan baris satu per satu. Baris yang gagal dilaporkan per baris dan
 * tidak menghentikan baris lain; baris yang sudah tersimpan langsung memegang
 * `source`-nya, sehingga mengulang tidak membuat akun ganda.
 */
export async function saveAccountRows(
  entries: ReadonlyArray<AccountRowEntry>,
  deps: SaveAccountRowsDeps,
): Promise<{ rows: AccountRow[]; errors: Record<string, AccountFormErrors> }> {
  const rows: AccountRow[] = []
  const errors: Record<string, AccountFormErrors> = {}

  for (const { row, input } of entries) {
    try {
      let saved = row.source

      if (saved === null) {
        saved = await deps.create(input)
      } else {
        const patch = diffAccount(saved, input)

        if (Object.keys(patch).length > 0) {
          saved = await deps.update(saved.id, patch)
        }
      }

      rows.push({ ...row, source: saved })
    } catch (error) {
      errors[row.key] = toAccountFormErrors(error)
      rows.push(row)
    }
  }

  return { rows, errors }
}
