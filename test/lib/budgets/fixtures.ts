import type {
  AxiosError,
  AxiosResponse,
  InternalAxiosRequestConfig,
} from 'axios'

import { api } from '#/lib/axios'
import type { BudgetDto } from '#/types/api/budget'

import { httpError, networkError, ok } from '../auth/fixtures'

/** PRD: P = 8 jt, T = 3 jt, S = 1,5 jt → F = 3,5 jt, periode 30 hari. */
export function makeBudget(overrides: Partial<BudgetDto> = {}): BudgetDto {
  return {
    id: 'budget-1',
    periodStart: '2026-11-01',
    periodEnd: '2026-11-30',
    totalDays: 30,
    income: 8_000_000,
    fixedTotal: 3_000_000,
    fixedItems: [
      {
        id: 'fx-1',
        name: 'Sewa',
        amount: 3_000_000,
        categoryId: null,
        dueDay: 1,
      },
    ],
    savingsTarget: 1_500_000,
    primaryGoalId: 'goal-1',
    flexibleFund: 3_500_000,
    maxRealistic: 5_000_000,
    savingsRejected: false,
    allocations: [],
    allocationTotal: 0,
    overAllocated: false,
    createdAt: '2026-11-01T03:00:00.000Z',
    updatedAt: '2026-11-01T03:00:00.000Z',
    ...overrides,
  }
}

type Reply = AxiosResponse | AxiosError
type Handler = (config: InternalAxiosRequestConfig) => Reply | Promise<Reply>

export const requests: Array<InternalAxiosRequestConfig> = []

/** Mengganti adapter `api`; kunci rute `"METHOD /path"`. Interceptor tetap asli. */
export function serve(routes: Record<string, Handler>) {
  requests.length = 0
  api.defaults.adapter = async (config) => {
    requests.push(config)

    const reply =
      await routes[
        `${(config.method ?? 'get').toUpperCase()} ${config.url ?? ''}`
      ](config)

    if (reply instanceof Error) throw reply

    return reply
  }
}

export function item(config: InternalAxiosRequestConfig, data: unknown) {
  return ok(config, { data })
}

export { httpError, networkError, ok }
