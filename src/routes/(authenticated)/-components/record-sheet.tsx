import { Link } from '@tanstack/react-router'
import { useMemo, useState } from 'react'

import { TransactionForm } from '#/components/transactions'
import { Button, EmptyState, Sheet } from '#/components/ui'
import { useAccounts } from '#/lib/accounts/queries'
import { useEnvelopeUsage } from '#/lib/budgets/envelope'
import { useCategories } from '#/lib/categories/queries'
import { useTransactionsView } from '#/lib/transactions/queries'
import { recordTransaction } from '#/lib/transactions/repository'
import type { LocalDate, TransactionInput } from '#/types/api/transaction'

import { findLastUsed } from './last-used'
import { linkButtonClass } from './link-button'

const SAVE_ERROR = 'Transaksi belum tersimpan di perangkat. Coba lagi.'

export interface RecordSheetProps {
  open: boolean
  onClose: () => void
  /** Tanggal lokal pengguna hari ini (default tanggal transaksi). */
  today: LocalDate
}

/**
 * Catat cepat dari Beranda (F05-3): `TransactionForm` di bottom sheet. Simpan
 * hanya menulis ke penyimpanan perangkat (outbox), jadi bekerja offline; sinkron
 * berjalan di latar. Akun dan kategori dibaca dari cache perangkat saat offline.
 */
export function RecordSheet({ open, onClose, today }: RecordSheetProps) {
  return (
    <Sheet open={open} title="Catat transaksi" onClose={onClose}>
      <RecordSheetBody today={today} onClose={onClose} />
    </Sheet>
  )
}

// Dirender hanya saat sheet terbuka, jadi pesan galat tidak terbawa ke
// pembukaan berikutnya.
function RecordSheetBody({
  today,
  onClose,
}: Pick<RecordSheetProps, 'today' | 'onClose'>) {
  const accountsQuery = useAccounts()
  const categoriesQuery = useCategories()
  const transactionsQuery = useTransactionsView()
  const { exhaustedCategoryIds } = useEnvelopeUsage()
  const [error, setError] = useState<string | null>(null)
  const rows = transactionsQuery.data
  const lastUsed = useMemo(() => findLastUsed(rows ?? []), [rows])

  async function handleSubmit(input: TransactionInput) {
    setError(null)

    try {
      await recordTransaction(input)
    } catch {
      setError(SAVE_ERROR)

      return
    }

    onClose()
  }

  if (accountsQuery.isPending || categoriesQuery.isPending) {
    return (
      <p className="py-8 text-center text-sm text-ink-muted" role="status">
        Memuat akun dan kategori…
      </p>
    )
  }

  if (accountsQuery.isError || categoriesQuery.isError) {
    return (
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
  }

  const { accounts } = accountsQuery.data

  if (accounts.every((account) => account.archivedAt !== null)) {
    return (
      <EmptyState
        action={
          <Link className={linkButtonClass('primary')} to="/accounts">
            Tambah akun
          </Link>
        }
        description="Transaksi dicatat ke sebuah akun. Tambahkan dompet atau rekening dulu."
        headingLevel={3}
        title="Belum ada akun aktif"
      />
    )
  }

  return (
    <TransactionForm
      accounts={accounts}
      categories={categoriesQuery.data.categories}
      error={error}
      exhaustedCategoryIds={exhaustedCategoryIds}
      lastUsedAccountId={lastUsed.accountId}
      lastUsedCategoryId={lastUsed.categoryId}
      today={today}
      onSubmit={handleSubmit}
    />
  )
}
