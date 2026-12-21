import { useId, useState } from 'react'
import type { FormEvent } from 'react'

import { NominalField } from '#/components/budget'
import { Button, Sheet } from '#/components/ui'
import { noticeClass } from '#/components/ui/cx'
import { useOnlineStatus } from '#/hooks/use-online-status'
import { mapGoalError } from '#/lib/goals/errors'
import { useSaveGoal } from '#/lib/goals/queries'
import type { GoalDto } from '#/types/api/goal'
import { formatRupiah } from '#/utils/rupiah'

export interface DepositSheetProps {
  goal: GoalDto
  onClose: () => void
}

/**
 * Catat setoran ke target tabungan: nominal ditambahkan ke `savedAmount`.
 * Batas harian periode ini tidak berubah (S terkunci per periode, K-6).
 */
export function DepositSheet({ goal, onClose }: DepositSheetProps) {
  const formId = useId()
  const online = useOnlineStatus()
  const save = useSaveGoal()
  const [amount, setAmount] = useState<number | null>(null)
  const [error, setError] = useState<string | undefined>()

  const total = goal.savedAmount + (amount ?? 0)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (amount === null || amount < 1) {
      setError('Isi jumlah setoran, minimal Rp 1.')

      return
    }

    if (!Number.isSafeInteger(total)) {
      setError('Nominal terlalu besar.')

      return
    }

    setError(undefined)

    try {
      await save.mutateAsync({ id: goal.id, input: { savedAmount: total } })
      onClose()
    } catch (caught) {
      const errors = mapGoalError(caught)

      setError(errors.savedAmount ?? errors.form)
    }
  }

  return (
    <Sheet
      description={`Terkumpul sekarang ${formatRupiah(goal.savedAmount)}.`}
      dismissible={!save.isPending}
      open
      title={`Catat setoran: ${goal.name}`}
      onClose={onClose}
    >
      <form
        className="flex flex-col gap-5"
        id={formId}
        noValidate
        onSubmit={handleSubmit}
      >
        <NominalField
          disabled={save.isPending}
          error={error}
          hint={
            amount
              ? `Terkumpul jadi ${formatRupiah(total)}. Batas harian periode ini tidak berubah.`
              : 'Batas harian periode ini tidak berubah.'
          }
          label="Jumlah setoran"
          placeholder="0"
          value={amount}
          onValueChange={(value) => {
            setAmount(value)
            setError(undefined)
          }}
        />

        {online ? null : (
          <p className={noticeClass} role="status">
            Butuh koneksi internet untuk menyimpan.
          </p>
        )}

        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button disabled={save.isPending} variant="outline" onClick={onClose}>
            Batal
          </Button>
          <Button
            disabled={!online}
            loading={save.isPending}
            loadingText="Menyimpan…"
            type="submit"
          >
            Simpan setoran
          </Button>
        </div>
      </form>
    </Sheet>
  )
}
