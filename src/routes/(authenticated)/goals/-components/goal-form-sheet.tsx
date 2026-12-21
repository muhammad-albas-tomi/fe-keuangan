import { useId, useState } from 'react'
import type { FormEvent } from 'react'

import {
  EMPTY_GOAL_VALUES,
  GoalForm,
  validateGoalForm,
} from '#/components/budget'
import type {
  GoalContext,
  GoalFormErrors,
  GoalFormValues,
} from '#/components/budget'
import { Button, Sheet } from '#/components/ui'
import { noticeClass } from '#/components/ui/cx'
import { useOnlineStatus } from '#/hooks/use-online-status'
import { mapGoalError } from '#/lib/goals/errors'
import { useSaveGoal } from '#/lib/goals/queries'
import type { GoalDto } from '#/types/api/goal'

import { diffGoal, editContext, toGoalFormValues } from './goal-values'

export interface GoalFormSheetProps {
  /** Target yang diubah, atau `null` untuk target baru. */
  goal: GoalDto | null
  context: GoalContext
  onClose: () => void
  /** Hanya saat mengubah: minta konfirmasi arsip/hapus di halaman. */
  onArchive: (goal: GoalDto) => void
  onDelete: (goal: GoalDto) => void
}

// Dirender hanya saat terbuka (pemanggil memberi `key` per target), jadi state
// form selalu mulai dari nilai target yang dipilih.
export function GoalFormSheet({
  goal,
  context,
  onClose,
  onArchive,
  onDelete,
}: GoalFormSheetProps) {
  const formId = useId()
  const online = useOnlineStatus()
  const save = useSaveGoal()
  const [values, setValues] = useState<GoalFormValues>(
    goal ? toGoalFormValues(goal) : EMPTY_GOAL_VALUES,
  )
  const [errors, setErrors] = useState<GoalFormErrors>({})

  const activeContext = goal
    ? editContext(goal, values.deadline, context)
    : context

  function handleChange(next: GoalFormValues) {
    setValues(next)
    setErrors({})
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    const result = validateGoalForm(values, activeContext)

    if (!result.ok) {
      setErrors(result.errors)

      return
    }

    setErrors({})

    try {
      if (goal) {
        const patch = diffGoal(goal, result.input)

        if (Object.keys(patch).length > 0) {
          await save.mutateAsync({ id: goal.id, input: patch })
        }
      } else {
        await save.mutateAsync({ input: result.input })
      }

      onClose()
    } catch (error) {
      setErrors(mapGoalError(error))
    }
  }

  return (
    <Sheet
      dismissible={!save.isPending}
      open
      title={goal ? 'Ubah target' : 'Tambah target'}
      onClose={onClose}
    >
      <form
        className="flex flex-col gap-5"
        id={formId}
        noValidate
        onSubmit={handleSubmit}
      >
        <GoalForm
          context={activeContext}
          disabled={save.isPending}
          errors={errors}
          lockType={goal !== null}
          values={values}
          onChange={handleChange}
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
            Simpan
          </Button>
        </div>
      </form>

      {goal ? (
        <div className="flex flex-col gap-1 border-t border-line pt-4">
          <Button
            disabled={save.isPending || !online}
            variant="ghost"
            onClick={() => onArchive(goal)}
          >
            Arsipkan target
          </Button>
          <Button
            disabled={save.isPending || !online}
            variant="ghost"
            onClick={() => onDelete(goal)}
          >
            Hapus target
          </Button>
          <p className="text-center text-xs text-ink-muted">
            Arsip menyembunyikan target dan bisa dibuka lagi. Hapus tidak bisa
            dibatalkan.
          </p>
        </div>
      ) : null}
    </Sheet>
  )
}
