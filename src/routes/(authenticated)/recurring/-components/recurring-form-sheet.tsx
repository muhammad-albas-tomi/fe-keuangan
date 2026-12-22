import { useRef, useState } from 'react'
import type { FormEvent } from 'react'

import { Button, EmptyState, Sheet } from '#/components/ui'
import { noticeClass } from '#/components/ui/cx'
import { useOnlineStatus } from '#/hooks/use-online-status'
import { useAccounts } from '#/lib/accounts/queries'
import { useCategories } from '#/lib/categories/queries'
import { mapRecurringError } from '#/lib/recurring/errors'
import type { RecurringFormErrors } from '#/lib/recurring/errors'
import { useSaveRecurring } from '#/lib/recurring/queries'
import type { AccountDto } from '#/types/api/account'
import type { CategoryDto } from '#/types/api/category'
import type { RecurringRuleDto } from '#/types/api/recurring'
import type { LocalDate } from '#/types/api/transaction'

import { RecurringForm } from './recurring-form'
import {
  diffRecurring,
  isScheduleChanged,
  newRecurringValues,
  placeErrors,
  toRecurringValues,
  validateRecurringForm,
  visibleFields,
} from './recurring-values'
import type { RecurringFormValues } from './recurring-values'

export interface RecurringFormSheetProps {
  /** Aturan yang diubah, atau `null` untuk aturan baru. */
  rule: RecurringRuleDto | null
  today: LocalDate
  onClose: () => void
}

/**
 * Sheet tambah/ubah aturan. Dirender hanya saat terbuka (pemanggil memberi
 * `key` per aturan), jadi isian selalu mulai dari aturan yang dipilih.
 */
export function RecurringFormSheet({
  rule,
  today,
  onClose,
}: RecurringFormSheetProps) {
  const accountsQuery = useAccounts()
  const categoriesQuery = useCategories()
  const [pending, setPending] = useState(false)
  const title = rule ? 'Ubah transaksi berulang' : 'Tambah transaksi berulang'

  let body

  if (accountsQuery.isPending || categoriesQuery.isPending) {
    body = (
      <p className="py-8 text-center text-sm text-ink-muted" role="status">
        Memuat akun dan kategori…
      </p>
    )
  } else if (accountsQuery.isError || categoriesQuery.isError) {
    body = (
      <EmptyState
        action={
          <Button
            variant="secondary"
            onClick={() => {
              if (accountsQuery.isError) void accountsQuery.refetch()
              if (categoriesQuery.isError) void categoriesQuery.refetch()
            }}
          >
            Coba lagi
          </Button>
        }
        description="Akun atau kategori belum bisa dimuat."
        headingLevel={3}
        title="Form belum siap"
      />
    )
  } else {
    body = (
      <RecurringFormBody
        accounts={accountsQuery.data.accounts}
        categories={categoriesQuery.data.categories}
        rule={rule}
        today={today}
        onClose={onClose}
        onPendingChange={setPending}
      />
    )
  }

  return (
    <Sheet dismissible={!pending} open title={title} onClose={onClose}>
      {body}
    </Sheet>
  )
}

interface RecurringFormBodyProps extends RecurringFormSheetProps {
  accounts: ReadonlyArray<AccountDto>
  categories: ReadonlyArray<CategoryDto>
  onPendingChange: (pending: boolean) => void
}

function RecurringFormBody({
  rule,
  today,
  accounts,
  categories,
  onClose,
  onPendingChange,
}: RecurringFormBodyProps) {
  const online = useOnlineStatus()
  const save = useSaveRecurring()
  const [values, setValues] = useState<RecurringFormValues>(() =>
    rule ? toRecurringValues(rule, today) : newRecurringValues(accounts, today),
  )
  const [errors, setErrors] = useState<RecurringFormErrors>({})
  const [pending, setPending] = useState(false)
  // Ref, bukan state: dua submit dalam satu tick belum melihat state baru.
  const submittingRef = useRef(false)

  const showStartOn = rule === null || isScheduleChanged(rule, values)

  function handleChange(next: RecurringFormValues) {
    setValues(next)
    setErrors({})
  }

  function setBusy(busy: boolean) {
    submittingRef.current = busy
    setPending(busy)
    onPendingChange(busy)
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (submittingRef.current) return

    const result = validateRecurringForm(values, {
      today,
      checkStartOn: showStartOn,
    })

    if (!result.ok) {
      setErrors(result.errors)

      return
    }

    setErrors({})

    const patch = rule ? diffRecurring(rule, result.input) : null

    if (patch && Object.keys(patch).length === 0) {
      onClose()

      return
    }

    setBusy(true)

    try {
      await (rule && patch
        ? save.mutateAsync({ id: rule.id, input: patch })
        : save.mutateAsync({ input: result.input }))
    } catch (error) {
      setErrors(
        placeErrors(
          mapRecurringError(error),
          visibleFields(values, showStartOn),
        ),
      )
      setBusy(false)

      return
    }

    setBusy(false)
    onClose()
  }

  return (
    <form
      className="flex flex-col gap-5"
      noValidate
      onSubmit={(event) => void handleSubmit(event)}
    >
      {rule ? (
        <p className="text-sm text-ink-muted">
          Perubahan hanya berlaku untuk kemunculan berikutnya.
        </p>
      ) : null}

      <RecurringForm
        accounts={accounts}
        categories={categories}
        disabled={pending}
        errors={errors}
        lockType={rule !== null}
        showStartOn={showStartOn}
        today={today}
        values={values}
        onChange={handleChange}
      />

      {online ? null : (
        <p className={noticeClass} role="status">
          Butuh koneksi internet untuk menyimpan.
        </p>
      )}

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <Button disabled={pending} variant="outline" onClick={onClose}>
          Batal
        </Button>
        <Button
          disabled={!online}
          loading={pending}
          loadingText="Menyimpan…"
          type="submit"
        >
          Simpan
        </Button>
      </div>
    </form>
  )
}
