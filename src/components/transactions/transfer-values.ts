import type { TransactionDraft } from '#/lib/transactions/repository'
import type { LocalDate } from '#/types/api/transaction'

import {
  MIN_OCCURRED_ON,
  NOTE_MAX_LENGTH,
  isLocalDate,
  shiftLocalDate,
} from './transaction-values'

export type TransferFormValues = {
  amount: number | null
  fromAccountId: string | null
  toAccountId: string | null
  occurredOn: string
  note: string
}

export type TransferFormField =
  'amount' | 'fromAccountId' | 'toAccountId' | 'occurredOn' | 'note'

export type TransferFormErrors = Partial<Record<TransferFormField, string>>

/**
 * Memvalidasi isian transfer (§3.6) dan membentuk draf transaksi `transfer`:
 * dua akun berbeda, tanpa kategori, bukan pengeluaran (D-35). `occurredAt`
 * diisi repositori dari jam perangkat saat dicatat.
 */
export function validateTransferForm(
  values: TransferFormValues,
  context: { today: LocalDate },
):
  | { ok: true; draft: TransactionDraft }
  | { ok: false; errors: TransferFormErrors } {
  const errors: TransferFormErrors = {}
  const note = values.note.trim()

  if (values.amount === null || values.amount < 1) {
    errors.amount = 'Isi nominalnya dulu.'
  }

  if (values.fromAccountId === null) errors.fromAccountId = 'Pilih akun asal.'

  if (values.toAccountId === null) {
    errors.toAccountId = 'Pilih akun tujuan.'
  } else if (values.toAccountId === values.fromAccountId) {
    errors.toAccountId = 'Akun asal dan tujuan harus berbeda.'
  }

  if (!isLocalDate(values.occurredOn)) {
    errors.occurredOn = 'Isi tanggal yang valid.'
  } else if (values.occurredOn < MIN_OCCURRED_ON) {
    errors.occurredOn = 'Tanggal terlalu lama.'
  } else if (values.occurredOn > shiftLocalDate(context.today, 1)) {
    errors.occurredOn = 'Tanggal tidak boleh lebih dari besok.'
  }

  if (note.length > NOTE_MAX_LENGTH) {
    errors.note = `Catatan maksimal ${NOTE_MAX_LENGTH} karakter.`
  }

  if (
    Object.keys(errors).length > 0 ||
    values.amount === null ||
    values.fromAccountId === null ||
    values.toAccountId === null
  ) {
    return { ok: false, errors }
  }

  return {
    ok: true,
    draft: {
      type: 'transfer',
      source: 'manual',
      accountId: values.fromAccountId,
      toAccountId: values.toAccountId,
      categoryId: null,
      amount: values.amount,
      occurredOn: values.occurredOn,
      note: note === '' ? null : note,
    },
  }
}
