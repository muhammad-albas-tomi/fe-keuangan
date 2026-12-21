import { useId, useState } from 'react'
import type { FormEvent } from 'react'

import { NominalField } from '#/components/budget'
import { Button, Select, Sheet } from '#/components/ui'
import { useMoveAllocation, useSetAllocation } from '#/lib/budgets/queries'
import { formatRupiah } from '#/utils/rupiah'

import {
  allocationCeiling,
  mapEnvelopeError,
  validateAllocation,
  validateMove,
} from './envelopes'
import type { EnvelopeFormErrors, EnvelopeRow, MoveErrors } from './envelopes'

export interface AllocationSheetProps {
  row: EnvelopeRow
  /** F periode ini (non-null: layar tidak membuka sheet tanpa pemasukan). */
  fund: number
  /** Σ jatah periode ini. */
  total: number
  onClose: () => void
}

// Dipasang hanya selama terbuka, sehingga isian selalu mulai dari nilai awal.
export function AllocationSheet({
  row,
  fund,
  total,
  onClose,
}: AllocationSheetProps) {
  const formId = useId()
  const setAllocation = useSetAllocation()
  const [amount, setAmount] = useState<number | null>(row.amount)
  const [errors, setErrors] = useState<EnvelopeFormErrors>({})
  const pending = setAllocation.isPending
  const current = row.amount ?? 0
  // Kategori yang bukan fleksibel lagi hanya boleh dilepas jatahnya.
  const removeOnly = !row.flexible

  async function submit(value: number | null) {
    try {
      await setAllocation.mutateAsync({
        categoryId: row.categoryId,
        amount: value,
      })
      onClose()
    } catch (caught) {
      setErrors(mapEnvelopeError(caught))
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    const message = validateAllocation({ amount, fund, total, current })

    setErrors(message ? { amount: message } : {})

    if (message === undefined) await submit(amount)
  }

  return (
    <Sheet
      dismissible={!pending}
      footer={
        <>
          <Button disabled={pending} variant="outline" onClick={onClose}>
            Batal
          </Button>
          {removeOnly ? null : (
            <Button
              form={formId}
              loading={pending}
              loadingText="Menyimpan…"
              type="submit"
            >
              Simpan
            </Button>
          )}
        </>
      }
      description={
        removeOnly
          ? 'Kategori ini bukan fleksibel lagi, jadi jatahnya tidak dihitung. Lepas jatahnya agar total jatah akurat.'
          : undefined
      }
      open
      title={`Jatah ${row.name}`}
      onClose={onClose}
    >
      <form
        className="flex flex-col gap-4"
        id={formId}
        noValidate
        onSubmit={handleSubmit}
      >
        {removeOnly ? (
          <p className="text-base text-ink tabular-nums">
            Jatah saat ini {formatRupiah(current)}
          </p>
        ) : (
          <NominalField
            error={errors.amount}
            hint={`Bisa dijatah sampai ${formatRupiah(allocationCeiling({ fund, total, current }))} untuk kategori ini.`}
            label="Jatah periode ini"
            placeholder="0"
            value={amount}
            onValueChange={(value) => {
              setErrors({})
              setAmount(value)
            }}
          />
        )}
        {(errors.form ?? errors.categoryId) ? (
          <p className="text-sm text-danger" role="alert">
            {errors.form ?? errors.categoryId}
          </p>
        ) : null}
      </form>
      {row.amount === null ? null : (
        <div className="flex flex-col gap-1 border-t border-line pt-3">
          <Button
            disabled={pending}
            variant="ghost"
            onClick={() => void submit(null)}
          >
            Hapus jatah
          </Button>
        </div>
      )}
    </Sheet>
  )
}

export interface MoveAllocationSheetProps {
  rows: ReadonlyArray<EnvelopeRow>
  onClose: () => void
}

export function MoveAllocationSheet({
  rows,
  onClose,
}: MoveAllocationSheetProps) {
  const formId = useId()
  const move = useMoveAllocation()
  const [fromCategoryId, setFrom] = useState('')
  const [toCategoryId, setTo] = useState('')
  const [amount, setAmount] = useState<number | null>(null)
  const [errors, setErrors] = useState<MoveErrors & EnvelopeFormErrors>({})
  const pending = move.isPending
  const sources = rows.filter((row) => row.flexible && (row.amount ?? 0) > 0)
  const targets = rows.filter(
    (row) => row.flexible && !row.archived && row.categoryId !== fromCategoryId,
  )
  const available =
    rows.find((row) => row.categoryId === fromCategoryId)?.amount ?? null

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    const invalid = validateMove({ fromCategoryId, toCategoryId, amount, rows })

    setErrors(invalid)

    if (Object.keys(invalid).length > 0 || amount === null) return

    try {
      await move.mutateAsync({ fromCategoryId, toCategoryId, amount })
      onClose()
    } catch (caught) {
      setErrors(mapEnvelopeError(caught))
    }
  }

  return (
    <Sheet
      dismissible={!pending}
      footer={
        <>
          <Button disabled={pending} variant="outline" onClick={onClose}>
            Batal
          </Button>
          <Button
            form={formId}
            loading={pending}
            loadingText="Memindahkan…"
            type="submit"
          >
            Pindahkan
          </Button>
        </>
      }
      description="Total jatah tidak berubah. Hanya periode ini yang terpengaruh."
      open
      title="Pindahkan jatah"
      onClose={onClose}
    >
      <form
        className="flex flex-col gap-4"
        id={formId}
        noValidate
        onSubmit={handleSubmit}
      >
        <Select
          error={errors.fromCategoryId}
          label="Dari"
          options={sources.map((row) => ({
            value: row.categoryId,
            label: `${row.name} (${formatRupiah(row.amount ?? 0)})`,
          }))}
          placeholder="Pilih kategori asal"
          value={fromCategoryId}
          onChange={(event) => {
            setErrors({})
            setFrom(event.target.value)
            if (event.target.value === toCategoryId) setTo('')
          }}
        />
        <Select
          error={errors.toCategoryId}
          label="Ke"
          options={targets.map((row) => ({
            value: row.categoryId,
            label: row.name,
          }))}
          placeholder="Pilih kategori tujuan"
          value={toCategoryId}
          onChange={(event) => {
            setErrors({})
            setTo(event.target.value)
          }}
        />
        <NominalField
          error={errors.amount}
          hint={
            available === null
              ? undefined
              : `Jatah tersedia ${formatRupiah(available)}.`
          }
          label="Jumlah"
          placeholder="0"
          value={amount}
          onValueChange={(value) => {
            setErrors({})
            setAmount(value)
          }}
        />
        {errors.form ? (
          <p className="text-sm text-danger" role="alert">
            {errors.form}
          </p>
        ) : null}
      </form>
    </Sheet>
  )
}
