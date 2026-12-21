import { recordTransaction } from '#/lib/transactions/repository'
import type { TransactionDraft } from '#/lib/transactions/repository'
import type { LocalDate } from '#/types/api/transaction'

export const ADJUSTMENT_NOTE = 'Koreksi saldo'

/** Selisih saldo nyata terhadap saldo tercatat; `null` bila sudah sama. */
export type AdjustmentPlan = {
  /** Saldo nyata lebih besar = pemasukan, lebih kecil = pengeluaran (D-10). */
  type: 'income' | 'expense'
  amount: number
}

export function planAdjustment(
  recordedBalance: number,
  actualBalance: number,
): AdjustmentPlan | null {
  const difference = actualBalance - recordedBalance

  if (difference === 0) return null

  return {
    type: difference > 0 ? 'income' : 'expense',
    amount: Math.abs(difference),
  }
}

/** Draf transaksi `adjustment` (D-10): tanpa kategori dan tujuan, tidak masuk U. */
export function adjustmentDraft(
  plan: AdjustmentPlan,
  input: { accountId: string; occurredOn: LocalDate },
): TransactionDraft {
  return {
    type: plan.type,
    source: 'adjustment',
    accountId: input.accountId,
    toAccountId: null,
    categoryId: null,
    amount: plan.amount,
    occurredOn: input.occurredOn,
    note: ADJUSTMENT_NOTE,
  }
}

/**
 * Mencatat koreksi saldo lewat outbox (bekerja offline). Mengembalikan `null`
 * bila saldo nyata sudah sama dengan yang tercatat (tidak ada yang ditulis).
 */
export async function recordAdjustment(input: {
  accountId: string
  recordedBalance: number
  actualBalance: number
  occurredOn: LocalDate
}) {
  const plan = planAdjustment(input.recordedBalance, input.actualBalance)

  if (plan === null) return null

  await recordTransaction(adjustmentDraft(plan, input))

  return plan
}
