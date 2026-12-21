import type { ReactNode } from 'react'

import { NominalField } from './nominal-field'

export interface IncomeFormProps {
  /** Pemasukan bulanan (P); `null` selama isian kosong. */
  income: number | null
  onIncomeChange: (income: number | null) => void
  /** Error validasi atau error server untuk `attr: income`. */
  error?: ReactNode
  hint?: ReactNode
  disabled?: boolean
  id?: string
}

/** Isian pemasukan bulanan (F02-1 langkah 1). Presentasional. */
export function IncomeForm({
  income,
  onIncomeChange,
  error,
  hint = 'Total gaji dan pemasukan rutin dalam satu bulan.',
  disabled,
  id,
}: IncomeFormProps) {
  return (
    <NominalField
      disabled={disabled}
      error={error}
      hint={hint}
      id={id}
      label="Pemasukan bulanan"
      placeholder="0"
      value={income}
      onValueChange={onIncomeChange}
    />
  )
}
