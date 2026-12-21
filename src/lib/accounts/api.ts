import { api } from '#/lib/axios'
import { getAll, put, remove, replaceAll } from '#/lib/db/stores'
import { ApiError } from '#/lib/errors/api-error'
import type { AccountDto, AccountType } from '#/types/api/account'
import type { ListResponse, Response } from '#/types/response'

/** Body `POST /accounts` (§2.3 #9). */
export type AccountInput = {
  name: string
  type: AccountType
  openingBalance: number
  icon: string
}

/** Body `PATCH /accounts/:id` (§2.3 #10). Field yang tidak dikirim tidak berubah. */
export type AccountPatch = Partial<AccountInput> & { archived?: boolean }

/**
 * - `network`: hasil `GET /accounts` terbaru dari server.
 * - `cache`: server tidak terjangkau; isi diambil dari IndexedDB (baca-saja, A-11).
 */
export type AccountsSnapshot = {
  accounts: AccountDto[]
  source: 'network' | 'cache'
}

/** Urutan tampil: tertua dulu (urutan dibuat), seri diurutkan nama. */
export function sortAccounts(accounts: ReadonlyArray<AccountDto>) {
  return [...accounts].sort(
    (a, b) =>
      a.createdAt.localeCompare(b.createdAt) || a.name.localeCompare(b.name),
  )
}

async function readCache(): Promise<AccountsSnapshot> {
  return { accounts: sortAccounts(await getAll('accounts')), source: 'cache' }
}

/**
 * Mengambil semua akun (aktif dan diarsipkan) sekali; filter aktif/diarsipkan
 * dilakukan di klien supaya satu cache IndexedDB cukup untuk kedua tampilan.
 * Berhasil → cache diganti. Offline atau server tak terjangkau → cache dibaca.
 * Error lain (4xx/5xx terstruktur) dilempar.
 */
export async function fetchAccounts(
  signal?: AbortSignal,
): Promise<AccountsSnapshot> {
  if (!navigator.onLine) return readCache()

  try {
    const response = await api.get<ListResponse<AccountDto>>('/accounts', {
      params: { status: 'all', isPaginate: false, orderBy: 'createdAt:ASC' },
      signal,
    })
    const accounts = response.data.data

    // Cache hanya pelengkap: gagal menulis (kuota, mode privat) tidak boleh
    // menyembunyikan data yang baru saja berhasil diambil.
    await replaceAll('accounts', accounts).catch(() => undefined)

    return { accounts: sortAccounts(accounts), source: 'network' }
  } catch (error) {
    if (error instanceof ApiError && error.isNetworkError()) return readCache()

    throw error
  }
}

export async function createAccount(input: AccountInput) {
  const response = await api.post<Response<AccountDto>>('/accounts', input)

  return response.data.data
}

export async function updateAccount(id: string, patch: AccountPatch) {
  const response = await api.patch<Response<AccountDto>>(
    `/accounts/${id}`,
    patch,
  )

  return response.data.data
}

/**
 * `DELETE /accounts/:id` (§3.3 #20): 204 tanpa isi. Akun yang punya transaksi
 * (termasuk tombstone) dijawab 409 `accountHasTransactions`.
 */
export async function deleteAccount(id: string) {
  await api.delete(`/accounts/${id}`)
}

/** Menghapus satu akun dari cache IndexedDB (best-effort). */
export function uncacheAccount(id: string) {
  return remove('accounts', id).catch(() => undefined)
}

/** Menyimpan satu akun hasil mutasi ke cache IndexedDB (best-effort). */
export function cacheAccount(account: AccountDto) {
  return put('accounts', account).catch(() => undefined)
}
