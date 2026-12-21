import { useState } from 'react'

import { Sheet } from '#/components/ui'
import { TransferForm } from '#/components/transactions/transfer-form'
import { localDateIn, resolveTimeZone } from '#/lib/accounts/today'
import { useAuth } from '#/lib/auth/context'
import { recordTransaction } from '#/lib/transactions/repository'
import type { TransactionDraft } from '#/lib/transactions/repository'
import type { AccountDto } from '#/types/api/account'
import { formatRupiah } from '#/utils/rupiah'

export interface TransferSheetProps {
  accounts: ReadonlyArray<AccountDto>
  onClose: () => void
  /** Transfer tersimpan di perangkat; pesan ringkas untuk layar daftar. */
  onRecorded: (message: string) => void
}

/** Transfer antar akun (F04-3, D-35): satu transaksi `transfer` lewat outbox, bisa offline. */
export function TransferSheet({
  accounts,
  onClose,
  onRecorded,
}: TransferSheetProps) {
  const timeZone = useAuth((store) => resolveTimeZone(store.user?.timezone))
  // Dibaca sekali saat sheet dibuka: tanggal default dan batas "besok".
  const [today] = useState(() => localDateIn(timeZone, new Date()))
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(draft: TransactionDraft) {
    setError(null)

    try {
      await recordTransaction(draft)
    } catch {
      setError('Transfer belum bisa disimpan di perangkat. Coba lagi.')

      return
    }

    const nameOf = (id: string | null) =>
      accounts.find((account) => account.id === id)?.name ?? 'akun'

    onRecorded(
      `Transfer ${formatRupiah(draft.amount)} dari ${nameOf(draft.accountId)} ke ${nameOf(draft.toAccountId)} dicatat.`,
    )
  }

  return (
    <Sheet open title="Transfer antar akun" onClose={onClose}>
      <TransferForm
        accounts={accounts}
        error={error}
        today={today}
        onSubmit={handleSubmit}
      />
    </Sheet>
  )
}
