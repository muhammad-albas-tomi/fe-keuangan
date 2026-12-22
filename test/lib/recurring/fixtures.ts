import { AxiosError } from 'axios'
import type { InternalAxiosRequestConfig } from 'axios'

import type {
  RecurringRuleDto,
  RecurringUpcomingDto,
} from '#/types/api/recurring'
import type { ErrorItem, ErrorResponse } from '#/types/response'

import { ok } from '../auth/fixtures'

export function makeRule(
  overrides: Partial<RecurringRuleDto> = {},
): RecurringRuleDto {
  return {
    id: 'rule-1',
    name: 'Listrik',
    type: 'expense',
    accountId: 'acc-1',
    categoryId: 'cat-listrik',
    amount: 350_000,
    note: null,
    frequency: 'monthly',
    dayOfWeek: null,
    dayOfMonth: 25,
    startOn: '2026-12-22',
    nextRunOn: '2026-12-25',
    lastRunOn: null,
    pausedAt: null,
    lastError: null,
    createdAt: '2026-12-22T03:00:00.000Z',
    updatedAt: '2026-12-22T03:00:00.000Z',
    ...overrides,
  }
}

export function makeUpcoming(
  overrides: Partial<RecurringUpcomingDto> = {},
): RecurringUpcomingDto {
  return {
    ruleId: 'rule-1',
    name: 'Listrik',
    type: 'expense',
    amount: 350_000,
    accountId: 'acc-1',
    categoryId: 'cat-listrik',
    dueOn: '2026-12-24',
    daysUntil: 2,
    isFixedBill: true,
    remind: true,
    ...overrides,
  }
}

export function list(
  config: InternalAxiosRequestConfig,
  data: RecurringRuleDto[],
) {
  return ok(config, {
    data,
    meta: { page: 1, totalPage: 1, totalData: data.length },
  })
}

/** Error 4xx LazyNest dengan `attr` per item (validasi bisnis, kontrak §3). */
export function fieldError(
  config: InternalAxiosRequestConfig,
  status: number,
  errors: Array<Omit<ErrorItem, 'detail'>>,
): AxiosError {
  const data: ErrorResponse = {
    type: status === 400 ? 'validationError' : 'conflictError',
    errors: errors.map((error) => ({ ...error, detail: error.code })),
    timestamp: '2026-12-22T03:00:00.000Z',
  }

  return new AxiosError(
    `HTTP ${status}`,
    AxiosError.ERR_BAD_REQUEST,
    config,
    {},
    { status, statusText: String(status), headers: {}, config, data },
  )
}

export { networkError, ok } from '../auth/fixtures'
export { item, requests, serve } from '../budgets/fixtures'
