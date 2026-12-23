import type { APIRequestContext, APIResponse } from '@playwright/test'

import type { AccountDto } from '#/types/api/account'
import type { BudgetUpdateInput } from '#/types/api/budget'
import type { CategoryDto } from '#/types/api/category'

import {
  authHeaders,
  createAccount,
  listCategories,
  registerUser,
  uniqueId,
  updateBudget,
} from './api.ts'
import type { TestUser, TransactionDraft } from './api.ts'
import { QA_TIME_ZONE, qaDate, qaIso } from './clock.ts'
import { sql } from './db.ts'
import { API_URL } from './env.ts'

/**
 * Periode berjalan semua skenario: 30 hari, hari ini hari ke-11, sisa 20 hari
 * termasuk hari ini. Selalu sama di tanggal berapa pun tes dijalankan, sehingga
 * angka yang diharapkan bisa dihitung tangan.
 */
export const PERIOD_START_DAY = -10
export const PERIOD_END_DAY = 19

export type FlowUser = TestUser & {
  account: AccountDto
  category: (name: string) => CategoryDto
}

/** Akun baru `qa-<flow>-<id>@example.test` di zona uji, dengan satu dompet. */
export async function registerFlowUser(
  request: APIRequestContext,
  flow: string,
): Promise<FlowUser> {
  const id = uniqueId()
  const user = await registerUser(request, {
    email: `qa-${flow}-${id}@example.test`,
    username: `qa_${id}`,
  })

  // `PATCH /me` baru berlaku besok (D-06).
  await sql(`UPDATE "users" SET "timezone" = $2 WHERE "id" = $1`, [
    user.id,
    QA_TIME_ZONE,
  ])

  const account = await createAccount(request, user, {
    openingBalance: 10_000_000,
  })
  const categories = await listCategories(request, user)

  return {
    ...user,
    timezone: QA_TIME_ZONE,
    account,
    category: (name) => {
      const found = categories.find((category) => category.name === name)

      if (!found) throw new Error(`Kategori "${name}" tidak ada`)

      return found
    },
  }
}

/**
 * Anggaran dibuat lewat `PUT /budgets/current` (juga mengisi
 * `trackingStartOn`), lalu tanggal periodenya digeser ke periode uji 30 hari.
 */
export async function setBudget(
  request: APIRequestContext,
  user: TestUser,
  input: BudgetUpdateInput,
) {
  const { id } = await updateBudget(request, user, input)

  await sql(
    `UPDATE "budgets" SET "periodStart" = $2, "periodEnd" = $3 WHERE "id" = $1`,
    [id, qaDate(PERIOD_START_DAY), qaDate(PERIOD_END_DAY)],
  )

  return id
}

/** Seolah pemasukan pertama kali diisi pada hari ke-`day`. */
export async function setTrackingStart(user: TestUser, day: number) {
  await sql(`UPDATE "users" SET "trackingStartOn" = $2 WHERE "id" = $1`, [
    user.id,
    qaDate(day),
  ])
}

/** Panggilan API sebagai `user`; tanpa `user` = tanpa token. */
export function callApi(
  request: APIRequestContext,
  user: TestUser | null,
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  path: string,
  data?: unknown,
): Promise<APIResponse> {
  return request.fetch(`${API_URL}${path}`, {
    method,
    data,
    headers: user ? authHeaders(user) : undefined,
  })
}

/** Seperti `callApi`, tetapi wajib 2xx; mengembalikan `data`. */
export async function apiData<T>(...args: Parameters<typeof callApi>) {
  const response = await callApi(...args)

  if (!response.ok()) {
    throw new Error(
      `${args[2]} ${args[3]} → ${response.status()}: ${await response.text()}`,
    )
  }

  return ((await response.json()) as { data: T }).data
}

/** Pengeluaran `amount` di kategori `name` pada hari ke-`day` (pukul 12.00). */
export function expense(
  user: FlowUser,
  name: string,
  amount: number,
  day = 0,
  note: string | null = null,
): TransactionDraft {
  return {
    type: 'expense',
    accountId: user.account.id,
    categoryId: user.category(name).id,
    amount,
    note,
    occurredOn: qaDate(day),
    occurredAt: qaIso(day, '12:00'),
  }
}
