import { Link } from '@tanstack/react-router'
import { useMemo } from 'react'

import { BigNumber, Button, EmptyState } from '#/components/ui'
import { cardClass, cx, focusRing, noticeClass } from '#/components/ui/cx'
import { useAccounts } from '#/lib/accounts/queries'
import { useTransactionsView } from '#/lib/transactions/queries'
import { accountBalances } from '#/lib/transactions/selectors'
import { formatRupiah } from '#/utils/rupiah'

import { linkButtonClass } from './link-button'

/**
 * Total saldo akun aktif. Saldo dihitung dari saldo awal + transaksi lokal
 * (cermin dan antrean), jadi berubah seketika setelah mencatat, juga offline.
 * Selama transaksi belum terbaca, saldo dari server dipakai.
 */
export function BalanceSummary() {
  const query = useAccounts()
  const transactions = useTransactionsView()
  const accounts = query.data?.accounts
  const rows = transactions.data
  const total = useMemo(() => {
    if (!accounts) return 0

    const active = accounts.filter((account) => account.archivedAt === null)
    const balances = rows ? accountBalances(active, rows) : null

    return active.reduce(
      (sum, account) => sum + (balances?.get(account.id) ?? account.balance),
      0,
    )
  }, [accounts, rows])

  if (query.isPending) {
    return (
      <div aria-busy="true" className="flex flex-col gap-2" role="status">
        <span className="sr-only">Memuat saldo…</span>
        <div className="h-4 w-20 rounded-full bg-surface-muted motion-safe:animate-pulse" />
        <div className="h-9 w-48 rounded-full bg-surface-muted motion-safe:animate-pulse" />
      </div>
    )
  }

  if (query.isError) {
    return (
      <EmptyState
        action={
          <Button variant="secondary" onClick={() => void query.refetch()}>
            Coba lagi
          </Button>
        }
        description="Periksa koneksi internet, lalu muat ulang."
        title="Saldo belum bisa dimuat"
      />
    )
  }

  const activeCount = query.data.accounts.filter(
    (account) => account.archivedAt === null,
  ).length

  if (activeCount === 0) {
    return (
      <div className={cardClass}>
        <EmptyState
          action={
            <Link className={linkButtonClass('primary')} to="/accounts">
              Tambah akun pertama
            </Link>
          }
          description="Tambahkan dompet, rekening bank, atau e-wallet untuk mencatat dan melihat total saldomu di sini."
          title="Mulai dari akun pertamamu"
        />
      </div>
    )
  }

  return (
    <section aria-label="Ringkasan saldo" className="flex flex-col gap-3">
      <div className={cx(cardClass, 'flex flex-col gap-1 p-6')}>
        <div className="flex items-center justify-between gap-4">
          <p className="text-sm text-ink-muted">Total saldo</p>
          <Link
            className={cx(
              '-my-2 -mr-2 inline-flex min-h-11 shrink-0 items-center rounded-full px-2 text-sm font-medium text-brand underline-offset-4 hover:underline',
              focusRing,
            )}
            to="/accounts"
          >
            Kelola akun
          </Link>
        </div>
        <BigNumber
          caption={`${activeCount} akun aktif`}
          value={formatRupiah(total)}
        />
      </div>
      {query.data.source === 'cache' ? (
        <p className={noticeClass} role="status">
          Menampilkan data yang tersimpan di perangkat.
        </p>
      ) : null}
    </section>
  )
}
