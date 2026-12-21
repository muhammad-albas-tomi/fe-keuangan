import type { GoalDto } from '#/types/api/goal'
import type { TransactionDto, TransactionInput } from '#/types/api/transaction'

export function makeTransactionInput(
  overrides: Partial<TransactionInput> = {},
): TransactionInput {
  return {
    type: 'expense',
    source: 'manual',
    accountId: 'acc-1',
    toAccountId: null,
    categoryId: 'cat-1',
    amount: 10_000,
    occurredOn: '2026-12-21',
    occurredAt: '2026-12-21T10:00:00+07:00',
    note: null,
    ...overrides,
  }
}

export function makeTransaction(
  overrides: Partial<TransactionDto> = {},
): TransactionDto {
  return {
    ...makeTransactionInput(),
    id: 'tx-1',
    clientId: 'op-1',
    version: 1,
    createdAt: '2026-12-21T03:00:00.000Z',
    updatedAt: '2026-12-21T03:00:00.000Z',
    deletedAt: null,
    ...overrides,
  }
}

export function makeGoal(overrides: Partial<GoalDto> = {}): GoalDto {
  return {
    id: 'goal-1',
    type: 'savings',
    name: 'Dana darurat',
    targetAmount: 3_000_000,
    savedAmount: 500_000,
    deadline: '2027-06-30',
    isPrimary: true,
    monthlyNeed: 400_000,
    progressPercent: 16,
    estimatedDate: null,
    archivedAt: null,
    createdAt: '2026-12-21T03:00:00.000Z',
    updatedAt: '2026-12-21T03:00:00.000Z',
    ...overrides,
  }
}
