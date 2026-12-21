import type {
  AxiosError,
  AxiosResponse,
  InternalAxiosRequestConfig,
} from 'axios'

import { api } from '#/lib/axios'
import type { CategoryDto } from '#/types/api/category'

import { httpError, networkError, ok } from '../auth/fixtures'

export function makeCategory(
  overrides: Partial<CategoryDto> = {},
): CategoryDto {
  return {
    id: 'cat-1',
    name: 'Makan',
    kind: 'flexible',
    monthlyLimit: null,
    archivedAt: null,
    createdAt: '2026-12-21T03:00:00.000Z',
    updatedAt: '2026-12-21T03:00:00.000Z',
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

export function list(config: InternalAxiosRequestConfig, data: CategoryDto[]) {
  return ok(config, {
    data,
    meta: { page: 1, totalPage: 1, totalData: data.length },
  })
}

export function item(config: InternalAxiosRequestConfig, data: CategoryDto) {
  return ok(config, { data })
}

export { httpError, networkError, ok }
