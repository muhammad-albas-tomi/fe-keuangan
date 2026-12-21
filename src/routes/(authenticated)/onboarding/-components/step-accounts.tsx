import { useState } from 'react'

import type { AccountFormErrors } from '#/lib/accounts/form'
import { useCreateAccount, useUpdateAccount } from '#/lib/accounts/queries'
import {
  rowsFromAccounts,
  saveAccountRows,
  validateAccountRows,
} from '#/lib/onboarding/accounts'
import type { AccountRow } from '#/lib/onboarding/accounts'
import type { AccountDto } from '#/types/api/account'

import { AccountRowsEditor } from './account-rows-editor'
import { StepFrame } from './step-frame'

export interface StepAccountsProps {
  accounts: ReadonlyArray<AccountDto>
  onDone: () => void
  onSkip: () => void
}

/** Langkah 4: buat atau ubah akun dengan saldo awal (S1 #9/#10, F04). */
export function StepAccounts({ accounts, onDone, onSkip }: StepAccountsProps) {
  const create = useCreateAccount()
  const update = useUpdateAccount()
  const [rows, setRows] = useState<AccountRow[]>(() =>
    rowsFromAccounts(accounts),
  )
  const [errors, setErrors] = useState<Record<string, AccountFormErrors>>({})
  const [saving, setSaving] = useState(false)

  async function submit() {
    const result = validateAccountRows(rows)

    if (!result.ok) {
      setErrors(result.errors)

      return
    }

    setErrors({})
    setSaving(true)

    try {
      const saved = await saveAccountRows(result.entries, {
        create: (input) => create.mutateAsync(input),
        update: (id, patch) => update.mutateAsync({ id, patch }),
      })

      setRows(saved.rows)
      setErrors(saved.errors)

      if (Object.keys(saved.errors).length === 0) onDone()
    } finally {
      setSaving(false)
    }
  }

  return (
    <StepFrame
      description="Berapa uang yang kamu pegang sekarang di tiap tempat? Saldo bisa dikoreksi nanti."
      pending={saving}
      title="Berapa saldo awalmu?"
      onSkip={onSkip}
      onSubmit={() => void submit()}
    >
      <AccountRowsEditor
        disabled={saving}
        errors={errors}
        rows={rows}
        onChange={(next) => {
          setRows(next)
          setErrors({})
        }}
      />
    </StepFrame>
  )
}
