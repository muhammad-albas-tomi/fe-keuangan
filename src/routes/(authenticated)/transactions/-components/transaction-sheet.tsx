import { useState } from 'react'

import { TransactionForm } from '#/components/transactions'
import { formatLocalDate } from '#/components/transactions/transaction-values'
import { Button, ConfirmDialog, Sheet } from '#/components/ui'
import { noticeClass } from '#/components/ui/cx'
import {
  deleteTransaction,
  editTransaction,
} from '#/lib/transactions/repository'
import type { TransactionRow } from '#/lib/transactions/view'
import type { AccountDto } from '#/types/api/account'
import type { CategoryDto } from '#/types/api/category'
import type { LocalDate, TransactionInput } from '#/types/api/transaction'
import { formatRupiah } from '#/utils/rupiah'

import { formInitialOf, rowSubtitle, rowTitle } from './history-values'

export interface TransactionSheetProps {
  row: TransactionRow
  /**
   * `edit`: isi dari baris (versi yang berlaku). `fix`: isi perubahan yang
   * ditolak server (`row.operation.data`), untuk diperbaiki lalu dikirim ulang.
   */
  mode: 'edit' | 'fix'
  /** `undefined` selama akun/kategori belum termuat (belum ada cache). */
  accounts: ReadonlyArray<AccountDto> | undefined
  categories: ReadonlyArray<CategoryDto> | undefined
  today: LocalDate
  onClose: () => void
}

const SAVE_FAILED =
  'Perubahan belum bisa disimpan di perangkat. Transaksi mungkin sudah dihapus; tutup lalu coba lagi.'
const DELETE_FAILED = 'Transaksi belum bisa dihapus dari perangkat. Coba lagi.'

// Dirender hanya saat terbuka; pemanggil memberi `key` per baris dan mode
// supaya isian selalu mulai dari baris yang dipilih.
export function TransactionSheet({
  row,
  mode,
  accounts,
  categories,
  today,
  onClose,
}: TransactionSheetProps) {
  const [saveError, setSaveError] = useState<string | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const source: TransactionInput =
    mode === 'fix' && row.operation?.data ? row.operation.data : row
  const initial = formInitialOf(source)
  const accountNames = new Map<string, string>(
    accounts?.map(({ id, name }) => [id, name]),
  )
  const categoryNames = new Map<string, string>(
    categories?.map(({ id, name }) => [id, name]),
  )
  const title = rowTitle(row, categoryNames)

  // `onSubmit` TransactionForm tidak boleh melempar: galat dipetakan ke pesan.
  async function save(input: TransactionInput) {
    setSaveError(null)

    try {
      await editTransaction(row.id, input)
      onClose()
    } catch {
      setSaveError(SAVE_FAILED)
    }
  }

  async function remove() {
    setDeleting(true)
    setDeleteError(null)

    try {
      await deleteTransaction(row.id)
      onClose()
    } catch {
      setConfirmingDelete(false)
      setDeleteError(DELETE_FAILED)
    } finally {
      setDeleting(false)
    }
  }

  return (
    <>
      <Sheet
        open
        title={
          initial === null
            ? 'Detail transaksi'
            : mode === 'fix'
              ? 'Perbaiki transaksi'
              : 'Ubah transaksi'
        }
        onClose={onClose}
      >
        {initial === null ? (
          <ReadOnlySummary
            accountNames={accountNames}
            row={row}
            title={title}
          />
        ) : accounts && categories ? (
          <TransactionForm
            accounts={accounts}
            categories={categories}
            error={saveError}
            initial={initial}
            submitLabel="Simpan perubahan"
            today={today}
            onSubmit={save}
          />
        ) : (
          <p className={noticeClass} role="status">
            Akun dan kategori belum termuat di perangkat ini. Sambungkan ke
            internet sekali agar transaksi bisa diubah.
          </p>
        )}

        {deleteError ? (
          <p className="text-sm text-danger" role="alert">
            {deleteError}
          </p>
        ) : null}

        <Button
          fullWidth
          className="text-danger"
          variant="outline"
          onClick={() => setConfirmingDelete(true)}
        >
          Hapus transaksi
        </Button>
      </Sheet>

      <ConfirmDialog
        destructive
        confirmLabel="Hapus"
        description={`${title}, ${formatRupiah(row.amount)}, ${formatLocalDate(row.occurredOn)}. Transaksi ini hilang dari riwayat dan saldo.`}
        open={confirmingDelete}
        pending={deleting}
        title="Hapus transaksi ini?"
        onCancel={() => setConfirmingDelete(false)}
        onConfirm={() => void remove()}
      />
    </>
  )
}

// Transfer dan penyesuaian saldo belum bisa diubah lewat form catat.
function ReadOnlySummary({
  row,
  title,
  accountNames,
}: {
  row: TransactionRow
  title: string
  accountNames: ReadonlyMap<string, string>
}) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-base font-medium text-ink">{title}</p>
      <p className="text-2xl font-light text-ink tabular-nums">
        {formatRupiah(row.amount)}
      </p>
      <p className="text-sm text-ink-muted">
        {[rowSubtitle(row, accountNames), formatLocalDate(row.occurredOn)]
          .filter(Boolean)
          .join(' · ')}
      </p>
      <p className={noticeClass}>
        Transfer dan penyesuaian saldo belum bisa diubah di sini. Kamu bisa
        menghapusnya.
      </p>
    </div>
  )
}
