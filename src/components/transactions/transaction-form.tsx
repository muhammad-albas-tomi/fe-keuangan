import { useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'

import {
  AmountDisplay,
  Button,
  RupiahKeypad,
  SegmentedControl,
  TextField,
} from '#/components/ui'
import { cx, focusRing } from '#/components/ui/cx'
import { toOffsetIso } from '#/lib/transactions/time'
import type { AccountDto } from '#/types/api/account'
import type { CategoryDto } from '#/types/api/category'
import type { LocalDate, TransactionInput } from '#/types/api/transaction'

import { AccountPicker } from './account-picker'
import { AmountShortcuts } from './amount-shortcuts'
import { CategoryChips } from './category-chips'
import {
  MIN_OCCURRED_ON,
  NOTE_MAX_LENGTH,
  formatLocalDate,
  isLocalDate,
  resolveDefaultAccountId,
  shiftLocalDate,
  validateTransactionForm,
} from './transaction-values'
import type {
  TransactionFormErrors,
  TransactionFormField,
  TransactionFormKind,
} from './transaction-values'

const KIND_OPTIONS = [
  { value: 'expense', label: 'Pengeluaran' },
  { value: 'income', label: 'Pemasukan' },
] as const satisfies ReadonlyArray<{
  value: TransactionFormKind
  label: string
}>

/** Nilai awal untuk mengubah transaksi yang sudah ada. */
export type TransactionFormInitial = Pick<
  TransactionInput,
  'accountId' | 'categoryId' | 'amount' | 'occurredOn' | 'occurredAt' | 'note'
> & { type: TransactionFormKind }

export interface TransactionFormProps {
  accounts: ReadonlyArray<AccountDto>
  categories: ReadonlyArray<CategoryDto>
  /** Tanggal lokal pengguna hari ini (D-06); tanggal default dan batas "besok". */
  today: LocalDate
  /** Akun yang dipakai pada pencatatan terakhir; menjadi akun awal. */
  lastUsedAccountId?: string | null
  /** Kategori yang dipakai pada pencatatan terakhir; tampil paling depan. */
  lastUsedCategoryId?: string | null
  /** Kategori yang jatah amplopnya habis; ditandai, tetap bisa dipilih (F06-4). */
  exhaustedCategoryIds?: ReadonlySet<string>
  /** Bila ada, form mengubah transaksi ini dan mempertahankan `occurredAt`. */
  initial?: TransactionFormInitial
  submitLabel?: string
  /** Kesalahan tingkat form dari pemanggil (mis. gagal menyimpan). */
  error?: ReactNode
  /** Sumber waktu perangkat untuk `occurredAt`; default `new Date()`. */
  now?: () => Date
  /**
   * Menerima `TransactionInput` yang sudah valid. Form terkunci sampai
   * promise-nya selesai; kembalikan promise yang menunggu sampai layar
   * berpindah agar ketukan ganda tidak mengirim dua kali.
   */
  onSubmit: (input: TransactionInput) => void | Promise<void>
}

/**
 * Form catat transaksi yang dioptimalkan untuk tiga ketukan: nominal lewat
 * papan angka, kategori (1), Simpan (2). Akun awal dari akun terakhir dipakai;
 * tanggal (default hari ini) dan catatan dilipat di "Detail". Presentasional:
 * tidak menyentuh jaringan atau penyimpanan.
 */
export function TransactionForm({
  accounts,
  categories,
  today,
  lastUsedAccountId,
  lastUsedCategoryId,
  exhaustedCategoryIds,
  initial,
  submitLabel = 'Simpan',
  error,
  now = () => new Date(),
  onSubmit,
}: TransactionFormProps) {
  const [type, setType] = useState<TransactionFormKind>(
    initial?.type ?? 'expense',
  )
  const [amount, setAmount] = useState<number | null>(initial?.amount ?? null)
  // `null` = pengguna belum memilih; akun awal dihitung saat render supaya ikut
  // data akun yang baru selesai dimuat.
  const [pickedAccountId, setPickedAccountId] = useState<string | null>(
    initial?.accountId ?? null,
  )
  const [categoryId, setCategoryId] = useState<string | null>(
    initial?.categoryId ?? null,
  )
  const [occurredOn, setOccurredOn] = useState<string>(
    initial?.occurredOn ?? today,
  )
  const [note, setNote] = useState(initial?.note ?? '')
  const [errors, setErrors] = useState<TransactionFormErrors>({})
  const [detailOpen, setDetailOpen] = useState(false)
  const [pending, setPending] = useState(false)
  // Ref, bukan state: dua submit dalam satu tick belum melihat state baru.
  const submittingRef = useRef(false)

  const accountId =
    pickedAccountId ?? resolveDefaultAccountId(accounts, lastUsedAccountId)
  const isExpense = type === 'expense'

  function clearError(field: TransactionFormField) {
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

    const result = validateTransactionForm(
      { type, amount, accountId, categoryId, occurredOn, note },
      {
        today,
        occurredAt: initial?.occurredAt ?? toOffsetIso(now()),
      },
    )

    if (!result.ok) {
      setErrors(result.errors)

      // Tanggal/catatan ada di bagian terlipat; buka agar galatnya terlihat.
      if (result.errors.occurredOn || result.errors.note) setDetailOpen(true)

      return
    }

    setErrors({})
    submittingRef.current = true
    setPending(true)

    try {
      await onSubmit(result.input)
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
      <SegmentedControl<TransactionFormKind>
        disabled={pending}
        hideLabel
        label="Jenis transaksi"
        options={KIND_OPTIONS}
        value={type}
        onChange={(next) => {
          setType(next)
          // Pemasukan tidak punya kategori (K-8a).
          if (next === 'income') setCategoryId(null)
          clearError('categoryId')
        }}
      />

      <div className="flex flex-col gap-3">
        <AmountDisplay error={errors.amount} value={amount} />
        <AmountShortcuts
          disabled={pending}
          value={amount}
          onSelect={changeAmount}
        />
      </div>

      {isExpense ? (
        <CategoryChips
          categories={categories}
          disabled={pending}
          error={errors.categoryId}
          exhaustedCategoryIds={exhaustedCategoryIds}
          lastUsedId={lastUsedCategoryId}
          value={categoryId}
          onChange={(next) => {
            setCategoryId(next)
            clearError('categoryId')
          }}
        />
      ) : null}

      <AccountPicker
        accounts={accounts}
        disabled={pending}
        error={errors.accountId}
        label={isExpense ? 'Bayar dari' : 'Masuk ke'}
        value={accountId}
        onChange={(next) => {
          setPickedAccountId(next)
          clearError('accountId')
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
