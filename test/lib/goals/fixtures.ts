import type { InternalAxiosRequestConfig } from 'axios'

import type { GoalDto } from '#/types/api/goal'

import { ok } from '../auth/fixtures'

export function makeGoal(overrides: Partial<GoalDto> = {}): GoalDto {
  return {
    id: 'goal-1',
    type: 'savings',
    name: 'Dana darurat',
    targetAmount: 3_000_000,
    savedAmount: 0,
    deadline: '2027-02-28',
    isPrimary: true,
    monthlyNeed: 1_000_000,
    progressPercent: 0,
    estimatedDate: null,
    archivedAt: null,
    createdAt: '2026-11-01T03:00:00.000Z',
    updatedAt: '2026-11-01T03:00:00.000Z',
    ...overrides,
  }
}

export function list(config: InternalAxiosRequestConfig, data: GoalDto[]) {
  return ok(config, {
    data,
    meta: { page: 1, totalPage: 1, totalData: data.length },
  })
}

export { httpError, networkError } from '../auth/fixtures'
export { item, requests, serve } from '../budgets/fixtures'
