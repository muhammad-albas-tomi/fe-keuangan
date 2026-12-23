import { randomUUID } from 'node:crypto'

import type { APIRequestContext, APIResponse } from '@playwright/test'

import type { AccountInput } from '#/lib/accounts/api'
import type { RegisterInput } from '#/lib/auth'
import type { AccountDto } from '#/types/api/account'
import type { AuthSessionDto } from '#/types/api/auth'
import type { BudgetDto, BudgetUpdateInput } from '#/types/api/budget'
import type { CategoryDto } from '#/types/api/category'
import type {
  SyncOperation,
  SyncPushRequest,
  SyncResultDto,
} from '#/types/api/sync'
import type { LocalDate, TransactionInput } from '#/types/api/transaction'
import type { UserDto } from '#/types/api/user'
import type { Response } from '#/types/response'

import { API_URL } from './env.ts'

/** Pengguna hasil `registerUser`: profil server + sandi + access token (umur 15 menit). */
export type TestUser = UserDto & { password: string; accessToken: string }

const TEST_PASSWORD = 'sandi-uji-e2e-123'
const DEFAULT_TIME_ZONE = 'Asia/Jakarta'

/** Potongan unik huruf kecil + angka, aman untuk username dan email. */
export function uniqueId() {
  return `${Date.now().toString(36)}${randomUUID().slice(0, 6)}`
}

/** Header Bearer untuk memanggil endpoint lain lewat `request` Playwright. */
export function authHeaders(user: Pick<TestUser, 'accessToken'>) {
  return { Authorization: `Bearer ${user.accessToken}` }
}

async function dataOf<T>(response: APIResponse): Promise<T> {
  if (!response.ok()) {
    throw new Error(
      `${response.url()} → ${response.status()}: ${await response.text()}`,
    )
  }

  const body = (await response.json()) as Response<T>

  return body.data
}

/** Daftar akun baru lewat `POST /auth/register` (email `@example.test`). */
export async function registerUser(
  request: APIRequestContext,
  overrides: Partial<RegisterInput> = {},
): Promise<TestUser> {
  const id = uniqueId()
  const input: RegisterInput = {
    email: `qa-${id}@example.test`,
    username: `qa_${id}`,
    password: TEST_PASSWORD,
    name: `Penguji ${id}`,
    ...overrides,
  }
  const session = await dataOf<AuthSessionDto>(
    await request.post(`${API_URL}/auth/register`, { data: input }),
  )

  return {
    ...session.user,
    password: input.password,
    accessToken: session.accessToken,
  }
}

/** `POST /accounts`. Nama unik per pengguna: beri `name` bila membuat lebih dari satu. */
export async function createAccount(
  request: APIRequestContext,
  user: TestUser,
  input: Partial<AccountInput> = {},
): Promise<AccountDto> {
  const body: AccountInput = {
    name: 'Dompet',
    type: 'cash',
    icon: 'wallet',
    openingBalance: 0,
    ...input,
  }

  return dataOf<AccountDto>(
    await request.post(`${API_URL}/accounts`, {
      headers: authHeaders(user),
      data: body,
    }),
  )
}

/**
 * `PUT /budgets/current`: mengisi pendapatan dan/atau tagihan tetap periode
 * berjalan. Pengguna tanpa anggaran dialihkan ke onboarding saat membuka
 * Beranda, jadi panggil ini dulu bila tes tidak menguji onboarding.
 */
export async function updateBudget(
  request: APIRequestContext,
  user: TestUser,
  input: BudgetUpdateInput,
): Promise<BudgetDto> {
  return dataOf<BudgetDto>(
    await request.put(`${API_URL}/budgets/current`, {
      headers: authHeaders(user),
      data: input,
    }),
  )
}

/** Semua kategori (termasuk 11 bawaan dan yang diarsipkan). */
export async function listCategories(
  request: APIRequestContext,
  user: TestUser,
): Promise<CategoryDto[]> {
  return dataOf<CategoryDto[]>(
    await request.get(`${API_URL}/categories`, {
      headers: authHeaders(user),
      params: { status: 'all', isPaginate: false },
    }),
  )
}

/** Tanggal lokal `YYYY-MM-DD` di zona pengguna (bawaan Asia/Jakarta), digeser `days` hari. */
export function localDate(days = 0, timeZone = DEFAULT_TIME_ZONE): LocalDate {
  return new Date(Date.now() + days * 86_400_000).toLocaleDateString('en-CA', {
    timeZone,
  })
}

/** Field wajib transaksi; sisanya diisi bawaan `pushTransactions`. */
export type TransactionDraft = Pick<
  TransactionInput,
  'type' | 'accountId' | 'amount'
> &
  Partial<TransactionInput>

function toInput(draft: TransactionDraft): TransactionInput {
  const occurredOn = draft.occurredOn ?? localDate()
  const time = new Date().toLocaleTimeString('en-GB', {
    timeZone: DEFAULT_TIME_ZONE,
    hour12: false,
  })

  return {
    source: 'manual',
    toAccountId: null,
    categoryId: null,
    note: null,
    occurredOn,
    // Offset Asia/Jakarta, zona bawaan pengguna baru.
    occurredAt: `${occurredOn}T${time}+07:00`,
    ...draft,
  }
}

/**
 * Buat transaksi lewat `POST /sync/transactions` (1–100 per panggilan).
 * Bawaan: `source: 'manual'`, tanpa kategori/akun tujuan/catatan, hari ini.
 * Pengeluaran manual wajib `categoryId` (lihat `listCategories`). Operasi
 * yang tidak berstatus `created` menggagalkan pemanggilan.
 */
export async function pushTransactions(
  request: APIRequestContext,
  user: TestUser,
  drafts: TransactionDraft[],
): Promise<SyncResultDto[]> {
  const operations: SyncOperation[] = drafts.map((draft) => ({
    clientId: randomUUID(),
    id: randomUUID(),
    baseVersion: null,
    data: toInput(draft),
  }))
  const body: SyncPushRequest = { operations }
  const results = await dataOf<SyncResultDto[]>(
    await request.post(`${API_URL}/sync/transactions`, {
      headers: authHeaders(user),
      data: body,
    }),
  )
  const failed = results.filter((result) => result.status !== 'created')

  if (failed.length > 0) {
    throw new Error(`Sinkron transaksi gagal: ${JSON.stringify(failed)}`)
  }

  return results
}
