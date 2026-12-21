import { makeTransaction, makeTransactionInput } from '../db/fixtures'
import type { OutboxOperation } from '#/lib/db/schema'
import type { TransactionRow } from '#/lib/transactions/view'
import type { TransactionDraft } from '#/lib/transactions/repository'
import type { AccountDto } from '#/types/api/account'
import type { CategoryDto } from '#/types/api/category'

export { makeTransaction, makeTransactionInput }

export function makeDraft(
  overrides: Partial<TransactionDraft> = {},
): TransactionDraft {
  const { occurredAt: _omit, ...draft } = makeTransactionInput()

  return { ...draft, ...overrides }
}

export function makeRow(
  overrides: Partial<TransactionRow> = {},
): TransactionRow {
  return {
    ...makeTransaction(),
    syncState: 'synced',
    onServer: true,
    operation: null,
    ...overrides,
  }
}

export function makeAccount(overrides: Partial<AccountDto> = {}): AccountDto {
  return {
    id: 'acc-1',
    name: 'Dompet',
    type: 'cash',
    icon: 'wallet',
    openingBalance: 0,
    balance: 0,
    archivedAt: null,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  }
}

export function makeCategory(
  overrides: Partial<CategoryDto> = {},
): CategoryDto {
  return {
    id: 'cat-1',
    name: 'Makan',
    kind: 'flexible',
    monthlyLimit: null,
    archivedAt: null,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  }
}

export function makeOperation(
  overrides: Partial<OutboxOperation> & { id: string; clientId: string },
): OutboxOperation {
  return {
    entity: 'transaction',
    baseVersion: null,
    status: 'pending',
    attempts: 0,
    lastError: null,
    createdAt: '2026-12-21T03:00:00.000Z',
    data: makeTransactionInput(),
    ...overrides,
  } as OutboxOperation
}
