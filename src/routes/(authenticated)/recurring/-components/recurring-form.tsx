import { NominalField } from '#/components/budget'
import { AccountPicker, CategoryChips } from '#/components/transactions'
import { NOTE_MAX_LENGTH } from '#/components/transactions/transaction-values'
import {
  ChoiceChip,
  ChoiceGroup,
  SegmentedControl,
  Select,
  TextField,
} from '#/components/ui'
import type { RecurringFormErrors } from '#/lib/recurring/errors'
import type { AccountDto } from '#/types/api/account'
import type { CategoryDto } from '#/types/api/category'
import type { RecurringFrequency, RecurringType } from '#/types/api/recurring'
import type { LocalDate } from '#/types/api/transaction'

import {
  FREQUENCY_LABEL,
  RECURRING_NAME_MAX_LENGTH,
  TYPE_LABEL,
  WEEKDAY_NAMES,
  withFrequency,
} from './recurring-values'
import type { RecurringFormValues } from './recurring-values'

export interface RecurringFormProps {
  values: RecurringFormValues
  onChange: (values: RecurringFormValues) => void
  accounts: ReadonlyArray<AccountDto>
  categories: ReadonlyArray<CategoryDto>
  today: LocalDate
  /** Error validasi klien atau server per `attr`; `form` tampil di atas. */
  errors?: RecurringFormErrors
  /** Jenis tidak bisa diubah pada aturan yang sudah ada (A-S3-5). */
  lockType?: boolean
  /** Tanggal mulai: selalu saat menambah, saat mengubah hanya bila jadwal diubah. */
  showStartOn: boolean
  disabled?: boolean
}

const TYPE_OPTIONS: ReadonlyArray<{ value: RecurringType; label: string }> = [
  { value: 'expense', label: TYPE_LABEL.expense },
  { value: 'income', label: TYPE_LABEL.income },
]

const FREQUENCY_OPTIONS: ReadonlyArray<{
  value: RecurringFrequency
  label: string
}> = [
  { value: 'daily', label: FREQUENCY_LABEL.daily },
  { value: 'weekly', label: FREQUENCY_LABEL.weekly },
  { value: 'monthly', label: FREQUENCY_LABEL.monthly },
]

const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const

const DAY_OF_MONTH_OPTIONS = Array.from({ length: 31 }, (_, index) => ({
  value: String(index + 1),
  label: `Tanggal ${index + 1}`,
}))

/** Form aturan transaksi berulang (F08-1). Presentasional. */
export function RecurringForm({
  values,
  onChange,
  accounts,
  categories,
  today,
  errors,
  lockType = false,
  showStartOn,
  disabled = false,
}: RecurringFormProps) {
  function patch(change: Partial<RecurringFormValues>) {
    onChange({ ...values, ...change })
  }

  return (
    <div className="flex flex-col gap-5">
      {errors?.form ? (
        <p className="text-sm text-danger" role="alert">
          {errors.form}
        </p>
      ) : null}

      <div className="flex flex-col gap-1.5">
        <SegmentedControl
          disabled={disabled || lockType}
          label="Jenis"
          options={TYPE_OPTIONS}
          value={values.type}
          onChange={(type) => patch({ type })}
        />
        {lockType ? (
          <p className="text-xs text-ink-muted">
            Jenis tidak bisa diubah. Hapus aturan ini lalu buat yang baru bila
            perlu.
          </p>
        ) : null}
        {errors?.type ? (
          <p className="text-sm text-danger" role="alert">
            {errors.type}
          </p>
        ) : null}
      </div>

      <TextField
        autoComplete="off"
        disabled={disabled}
        error={errors?.name}
        label="Nama"
        maxLength={RECURRING_NAME_MAX_LENGTH}
        placeholder={
          values.type === 'expense' ? 'Mis. Listrik' : 'Mis. Gaji bulanan'
        }
        value={values.name}
        onChange={(event) => patch({ name: event.target.value })}
      />

      <NominalField
        disabled={disabled}
        error={errors?.amount}
        label="Nominal"
        placeholder="0"
        value={values.amount}
        onValueChange={(amount) => patch({ amount })}
      />

      <AccountPicker
        accounts={accounts}
        disabled={disabled}
        error={errors?.accountId}
        value={values.accountId}
        onChange={(accountId) => patch({ accountId })}
      />

      {values.type === 'expense' ? (
        <CategoryChips
          categories={categories}
          disabled={disabled}
          error={errors?.categoryId}
          value={values.categoryId}
          onChange={(categoryId) => patch({ categoryId })}
        />
      ) : null}

      <div className="flex flex-col gap-1.5">
        <SegmentedControl
          disabled={disabled}
          label="Frekuensi"
          options={FREQUENCY_OPTIONS}
          value={values.frequency}
          onChange={(frequency) =>
            onChange(withFrequency(values, frequency, today))
          }
        />
        {errors?.frequency ? (
          <p className="text-sm text-danger" role="alert">
            {errors.frequency}
          </p>
        ) : null}
      </div>

      {values.frequency === 'weekly' ? (
        <ChoiceGroup error={errors?.dayOfWeek} label="Hari">
          {(name) =>
            WEEKDAYS.map((day) => (
              <ChoiceChip
                checked={values.dayOfWeek === day}
                disabled={disabled}
                key={day}
                name={name}
                value={String(day)}
                onSelect={() => patch({ dayOfWeek: day })}
              >
                {WEEKDAY_NAMES[day]}
              </ChoiceChip>
            ))
          }
        </ChoiceGroup>
      ) : null}

      {values.frequency === 'monthly' ? (
        <Select
          disabled={disabled}
          error={errors?.dayOfMonth}
          hint="Untuk tanggal 29–31, bulan yang lebih pendek memakai hari terakhir bulan itu."
          label="Tanggal"
          options={DAY_OF_MONTH_OPTIONS}
          placeholder="Pilih tanggal"
          value={values.dayOfMonth === null ? '' : String(values.dayOfMonth)}
          onChange={(event) =>
            patch({
              dayOfMonth:
                event.target.value === '' ? null : Number(event.target.value),
            })
          }
        />
      ) : null}

      {showStartOn ? (
        <TextField
          disabled={disabled}
          error={errors?.startOn}
          hint="Transaksi pertama dibuat pada jadwal pertama mulai tanggal ini."
          label="Tanggal mulai"
          min={today}
          type="date"
          value={values.startOn}
          onChange={(event) => patch({ startOn: event.target.value })}
        />
      ) : null}

      <TextField
        autoComplete="off"
        disabled={disabled}
        error={errors?.note}
        hint="Kosongkan agar transaksi memakai nama aturan sebagai catatan."
        label="Catatan (opsional)"
        maxLength={NOTE_MAX_LENGTH}
        value={values.note}
        onChange={(event) => patch({ note: event.target.value })}
      />
    </div>
  )
}
