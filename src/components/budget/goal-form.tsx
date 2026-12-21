import { SegmentedControl, TextField } from '#/components/ui'
import { cx } from '#/components/ui/cx'
import type { GoalType } from '#/types/api/goal'
import { formatRupiah } from '#/utils/rupiah'

import {
  GOAL_NAME_MAX_LENGTH,
  previewGoal,
  rejectionMessage,
} from './goal-preview'
import type {
  GoalContext,
  GoalFormErrors,
  GoalFormValues,
} from './goal-preview'
import { NominalField } from './nominal-field'

export interface GoalFormProps {
  values: GoalFormValues
  onChange: (values: GoalFormValues) => void
  /** Hitungan pratinjau dari anggaran periode berjalan. */
  context: GoalContext
  /** Error validasi klien atau server per `attr`. */
  errors?: GoalFormErrors
  /** Tipe tidak bisa diganti saat mengubah target yang sudah ada. */
  lockType?: boolean
  disabled?: boolean
}

const TYPE_OPTIONS: ReadonlyArray<{ value: GoalType; label: string }> = [
  { value: 'savings', label: 'Tabungan' },
  { value: 'spending_cap', label: 'Batas belanja' },
]

/** Form target tabungan / batas belanja dengan pratinjau (F03). Presentasional. */
export function GoalForm({
  values,
  onChange,
  context,
  errors,
  lockType = false,
  disabled = false,
}: GoalFormProps) {
  const savings = values.type === 'savings'

  function patch(change: Partial<GoalFormValues>) {
    onChange({ ...values, ...change })
  }

  return (
    <div className="flex flex-col gap-5">
      <SegmentedControl
        disabled={disabled || lockType}
        label="Jenis target"
        options={TYPE_OPTIONS}
        value={values.type}
        onChange={(type) => patch({ type })}
      />

      <TextField
        autoComplete="off"
        disabled={disabled}
        error={errors?.name}
        label="Nama target"
        maxLength={GOAL_NAME_MAX_LENGTH}
        placeholder={savings ? 'Mis. Dana liburan' : 'Mis. Batas jajan'}
        value={values.name}
        onChange={(event) => patch({ name: event.target.value })}
      />

      <NominalField
        disabled={disabled}
        error={errors?.targetAmount}
        hint={savings ? undefined : 'Batas total belanja fleksibel per bulan.'}
        label={savings ? 'Jumlah target' : 'Batas belanja per bulan'}
        placeholder="0"
        value={values.targetAmount}
        onValueChange={(targetAmount) => patch({ targetAmount })}
      />

      {savings ? (
        <>
          <NominalField
            disabled={disabled}
            error={errors?.savedAmount}
            hint="Kosongkan bila belum ada."
            label="Sudah terkumpul"
            placeholder="0"
            value={values.savedAmount}
            onValueChange={(savedAmount) => patch({ savedAmount })}
          />
          <TextField
            disabled={disabled}
            error={errors?.deadline}
            label="Tenggat"
            min={context.today}
            type="date"
            value={values.deadline}
            onChange={(event) => patch({ deadline: event.target.value })}
          />
        </>
      ) : null}

      <GoalPreviewPanel context={context} values={values} />

      {errors?.form ? (
        <p className="text-sm text-danger" role="alert">
          {errors.form}
        </p>
      ) : null}
    </div>
  )
}

function GoalPreviewPanel({
  values,
  context,
}: {
  values: GoalFormValues
  context: GoalContext
}) {
  const preview = previewGoal(values, context)

  let body = (
    <p className="text-sm text-ink-muted">
      {values.type === 'savings'
        ? 'Isi jumlah target dan tenggat untuk melihat kebutuhan per bulan.'
        : 'Isi batas belanja untuk melihat dampaknya pada dana fleksibel.'}
    </p>
  )
  let tone = 'bg-surface-muted'

  if (preview?.type === 'savings') {
    const rejected = preview.rejected === true

    tone = rejected ? 'bg-danger-soft' : 'bg-accent-soft'
    body = (
      <>
        <p className="text-sm text-ink-muted">Perlu menabung</p>
        <p className="flex flex-wrap items-baseline gap-x-2">
          <span
            className={cx(
              'text-3xl font-light tracking-tight tabular-nums',
              rejected ? 'text-danger' : 'text-brand',
            )}
          >
            {formatRupiah(preview.monthlyNeed)}
          </span>
          <span className="text-sm text-ink-muted">/ bulan</span>
        </p>
        <p className="text-sm text-ink-muted">
          {preview.monthlyNeed === 0
            ? 'Jumlah terkumpul sudah mencukupi target.'
            : `Selama ${preview.monthsLeft} periode sampai tenggat.`}
        </p>
        {rejected && preview.maxRealistic !== null ? (
          <p className="text-sm font-medium text-danger">
            {rejectionMessage(preview.maxRealistic)}
          </p>
        ) : null}
        {preview.rejected === null ? (
          <p className="text-sm text-ink-muted">
            Isi pemasukan dulu agar target ini bisa dicek kewajarannya.
          </p>
        ) : null}
      </>
    )
  } else if (preview?.type === 'spending_cap') {
    tone = 'bg-accent-soft'
    body =
      preview.flexibleFund === null ? (
        <p className="text-sm text-ink-muted">
          Batas ini membatasi belanja fleksibel per bulan. Isi pemasukan untuk
          melihat dana fleksibelnya.
        </p>
      ) : (
        <>
          <p className="text-sm text-ink-muted">Dana fleksibel jadi</p>
          <p className="flex flex-wrap items-baseline gap-x-2">
            <span className="text-3xl font-light tracking-tight text-brand tabular-nums">
              {formatRupiah(preview.flexibleFund)}
            </span>
            <span className="text-sm text-ink-muted">/ bulan</span>
          </p>
        </>
      )
  }

  return (
    <div
      aria-live="polite"
      className={cx('flex flex-col gap-1 rounded-control px-5 py-4', tone)}
    >
      {body}
    </div>
  )
}
