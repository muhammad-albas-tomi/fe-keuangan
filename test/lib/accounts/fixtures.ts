import { ApiError } from '#/lib/errors/api-error'
import type { AccountDto } from '#/types/api/account'

export function makeAccount(overrides: Partial<AccountDto> = {}): AccountDto {
  return {
    id: 'acc-1',
    name: 'Dompet',
    type: 'cash',
    icon: 'wallet',
    openingBalance: 50_000,
    balance: 50_000,
    archivedAt: null,
    createdAt: '2026-12-21T03:00:00.000Z',
    updatedAt: '2026-12-21T03:00:00.000Z',
    ...overrides,
  }
}

const TIMESTAMP = '2026-12-21T03:00:00.000Z'

/** Error terstruktur LazyNest (§2.1) seperti yang dilempar interceptor `api`. */
export function apiError(
  status: number,
  errors: Array<{ code: string; attr?: string | null; detail?: string }>,
) {
  return new ApiError(
    {
      type: status === 409 ? 'conflictError' : 'validationError',
      errors: errors.map(({ code, attr = null, detail = code }) => ({
        code,
        attr,
        detail,
      })),
      timestamp: TIMESTAMP,
    },
    status,
  )
}

/** Request tanpa respons (offline, DNS, CORS): `ApiError` bertipe `network_error`. */
export function networkApiError() {
  return new ApiError({
    type: 'network_error',
    errors: [{ code: 'ERR_NETWORK', detail: 'Network Error', attr: null }],
    timestamp: TIMESTAMP,
  })
}
