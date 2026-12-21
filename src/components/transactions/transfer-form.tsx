import { useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'

import { AmountDisplay, Button, RupiahKeypad, TextField } from '#/components/ui'
import { cx, focusRing } from '#/components/ui/cx'
import type { TransactionDraft } from '#/lib/transactions/repository'
import type { AccountDto } from '#/types/api/account'
import type { LocalDate } from '#/types/api/transaction'

import { AccountPicker } from './account-picker'
import {
  MIN_OCCURRED_ON,
  NOTE_MAX_LENGTH,
  formatLocalDate,
  isLocalDate,
  resolveDefaultAccountId,
  selectableAccounts,
  shiftLocalDate,
} from './transaction-values'
import { validateTransferForm } from './transfer-values'
import type { TransferFormErrors, TransferFormField } from './transfer-values'

export interface TransferFormProps {
  accounts: ReadonlyArray<AccountDto>
  /** Tanggal lokal pengguna hari ini (D-06); tanggal default dan batas "besok". */
  today: LocalDate
  /** Akun yang dipakai pada pencatatan terakhir; menjadi akun asal awal. */
  lastUsedAccountId?: string | null
  submitLabel?: string
  /** Kesalahan tingkat form dari pemanggil (mis. gagal menyimpan). */
  error?: ReactNode
  /**
   * Menerima draf transfer yang sudah valid. Form terkunci sampai promise-nya
   * selesai. Seperti `TransactionForm`, tidak boleh melempar: tangani galat
   * sendiri dan tampilkan lewat prop `error`.
   */
  onSubmit: (draft: TransactionDraft) => void | Promise<void>
}

/**
 * Form transfer antar akun: akun asal, akun tujuan, nominal lewat papan angka,
 * dan tanggal (dilipat di "Detail"). Dengan tepat dua akun aktif, tujuan
 * terisi otomatis. Presentasional: tidak menyentuh jaringan atau penyimpanan.
 */
export function TransferForm({
  accounts,
  today,
  lastUsedAccountId,
  submitLabel = 'Transfer',
  error,
  onSubmit,
}: TransferFormProps) {
  const [amount, setAmount] = useState<number | null>(null)
  const [pickedFromId, setPickedFromId] = useState<string | null>(null)
  const [pickedToId, setPickedToId] = useState<string | null>(null)
  const [occurredOn, setOccurredOn] = useState<string>(today)
  const [note, setNote] = useState('')
  const [errors, setErrors] = useState<TransferFormErrors>({})
  const [detailOpen, setDetailOpen] = useState(false)
  const [pending, setPending] = useState(false)
  // Ref, bukan state: dua submit dalam satu tick belum melihat state baru.
  const submittingRef = useRef(false)

  const active = selectableAccounts(accounts, null)
  const fromId =
    pickedFromId ?? resolveDefaultAccountId(accounts, lastUsedAccountId)
  const destinations = active.filter((account) => account.id !== fromId)
  // Tujuan yang sama dengan asal (asal diganti setelah memilih) dianggap belum
  // dipilih; satu-satunya kandidat dipilih otomatis.
  const toId =
    pickedToId !== null && pickedToId !== fromId
      ? pickedToId
      : destinations.length === 1
        ? destinations[0].id
        : null

  function clearError(field: TransferFormField) {
    setErrors((current) => {
      if (!(field in current)) return current

      const { [field]: _removed, ...rest } = current

      return rest
    })
  }

  function changeAmount(next: number | null) {
    setAmount(next)
    clearError('amount')
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (submittingRef.current) return

    const result = validateTransferForm(
      {
        amount,
        fromAccountId: fromId,
        toAccountId: toId,
        occurredOn,
        note,
      },
      { today },
    )

    if (!result.ok) {
      setErrors(result.errors)

      if (result.errors.occurredOn || result.errors.note) setDetailOpen(true)

      return
    }

    setErrors({})
    submittingRef.current = true
    setPending(true)

    try {
      await onSubmit(result.draft)
    } finally {
      submittingRef.current = false
      setPending(false)
    }
  }

  const detailSummary = [
    occurredOn === today
      ? 'Hari ini'
      : isLocalDate(occurredOn)
        ? formatLocalDate(occurredOn)
        : 'Tanggal belum diisi',
    note.trim() === '' ? null : 'ada catatan',
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <form
      className="flex flex-col gap-3"
      noValidate
      onSubmit={(event) => void handleSubmit(event)}
    >
      <AmountDisplay error={errors.amount} value={amount} />

      <AccountPicker
        accounts={accounts}
        disabled={pending}
        error={errors.fromAccountId}
        label="Dari"
        value={fromId}
        onChange={(next) => {
          setPickedFromId(next)
          clearError('fromAccountId')
          clearError('toAccountId')
        }}
      />

      <AccountPicker
        accounts={destinations}
        disabled={pending}
        error={errors.toAccountId}
        label="Ke"
        value={toId}
        onChange={(next) => {
          setPickedToId(next)
          clearError('toAccountId')
        }}
      />

      <details
        className="group rounded-control border border-line bg-surface"
        open={detailOpen}
        onToggle={(event) => setDetailOpen(event.currentTarget.open)}
      >
        <summary
          className={cx(
            'flex min-h-12 cursor-pointer items-center justify-between gap-3 rounded-control px-4 text-sm font-medium text-ink',
            focusRing,
          )}
        >
          Detail
          <span className="ml-auto truncate font-normal text-ink-muted">
            {detailSummary}
          </span>
          <svg
            aria-hidden="true"
            className="size-5 shrink-0 text-ink-muted transition-transform group-open:rotate-180"
            fill="none"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="1.75"
            viewBox="0 0 24 24"
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
        </summary>
        <div className="flex flex-col gap-4 px-4 pt-1 pb-4">
          <TextField
            disabled={pending}
            error={errors.occurredOn}
            label="Tanggal"
            max={shiftLocalDate(today, 1)}
            min={MIN_OCCURRED_ON}
            name="occurredOn"
            type="date"
            value={occurredOn}
            onChange={(event) => {
              setOccurredOn(event.target.value)
              clearError('occurredOn')
            }}
          />
          <TextField
            autoComplete="off"
            disabled={pending}
            error={errors.note}
            hint={`${note.length}/${NOTE_MAX_LENGTH}`}
            label="Catatan"
            maxLength={NOTE_MAX_LENGTH}
            name="note"
            placeholder="Opsional"
            value={note}
            onChange={(event) => {
              setNote(event.target.value)
              clearError('note')
            }}
          />
        </div>
      </details>

      <RupiahKeypad
        disabled={pending}
        value={amount}
        onValueChange={changeAmount}
      />

      {error ? (
        <p className="text-sm text-danger" role="alert">
          {error}
        </p>
      ) : null}

      <Button
        fullWidth
        loading={pending}
        loadingText="Menyimpan..."
        type="submit"
      >
        {submitLabel}
      </Button>
    </form>
  )
}
