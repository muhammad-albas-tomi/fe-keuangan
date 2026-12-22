import { useMemo, useState } from 'react'

import { Button, EmptyState, ListGroup, Select } from '#/components/ui'
import { noticeClass, pageTitleClass } from '#/components/ui/cx'
import { useOnlineStatus } from '#/hooks/use-online-status'
import { useAccounts } from '#/lib/accounts/queries'
import { useAuth } from '#/lib/auth/context'
import { useCategories } from '#/lib/categories/queries'
import { resolveTimeZone, useToday } from '#/lib/daily-limit/today'
import {
  deleteTransaction,
  discardOperation,
} from '#/lib/transactions/repository'
import { useTransactionsView } from '#/lib/transactions/queries'
import type { TransactionFilter, TransactionRow } from '#/lib/transactions/view'
import { formatRupiah } from '#/utils/rupiah'

import { PAGE_SIZE, dayLabel, groupByDay, takeDays } from './history-values'
import { TransactionRowItem } from './transaction-row'
import { TransactionSheet } from './transaction-sheet'

type Selected = { row: TransactionRow; mode: 'edit' | 'fix' } | null
type Filters = { accountId: string; categoryId: string }

const NO_FILTER: Filters = { accountId: '', categoryId: '' }
const ACTION_FAILED =
  'Perubahan belum bisa disimpan di perangkat. Coba lagi sebentar lagi.'

function toFilter({ accountId, categoryId }: Filters): TransactionFilter {
  return {
    accountId: accountId === '' ? undefined : accountId,
    categoryId: categoryId === '' ? undefined : categoryId,
  }
}

export function TransactionsPage() {
  const online = useOnlineStatus()
  const timeZone = useAuth((store) => store.user?.timezone)
  const accountsQuery = useAccounts()
  const categoriesQuery = useCategories()
  const accounts = accountsQuery.data?.accounts
  const categories = categoriesQuery.data?.categories

  const [filters, setFilters] = useState<Filters>(NO_FILTER)
  const [limit, setLimit] = useState(PAGE_SIZE)
  const [selected, setSelected] = useState<Selected>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  const filter = useMemo(() => toFilter(filters), [filters])
  const query = useTransactionsView(filter)
  const filtered =
    filter.accountId !== undefined || filter.categoryId !== undefined

  const accountNames = useMemo(
    () => new Map(accounts?.map(({ id, name }) => [id, name] as const)),
    [accounts],
  )
  const categoryNames = useMemo(
    () => new Map(categories?.map(({ id, name }) => [id, name] as const)),
    [categories],
  )
  const groups = useMemo(() => groupByDay(query.data ?? []), [query.data])
  const visible = useMemo(() => takeDays(groups, limit), [groups, limit])
  const shown = visible.reduce((sum, group) => sum + group.rows.length, 0)
  const total = query.data?.length ?? 0
  const today = useToday(resolveTimeZone(timeZone))

  function changeFilters(next: Filters) {
    setFilters(next)
    setLimit(PAGE_SIZE)
  }

  async function discard({ id, operation }: TransactionRow) {
    if (operation) await run(id, () => discardOperation(operation.clientId))
  }

  async function run(id: string, action: () => Promise<unknown>) {
    setBusyId(id)
    setActionError(null)

    try {
      await action()
    } catch {
      setActionError(ACTION_FAILED)
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="flex flex-1 flex-col gap-5">
      <header>
        <h1 className={pageTitleClass}>Riwayat</h1>
      </header>

      {!online ? (
        <p className={noticeClass} role="status">
          Kamu sedang offline. Riwayat dibaca dari perangkat; perubahan
          tersimpan dulu dan dikirim saat tersambung.
        </p>
      ) : null}

      <div className="grid grid-cols-2 gap-3">
        <Select
          disabled={accounts === undefined}
          label="Akun"
          options={(accounts ?? []).map(({ id, name }) => ({
            value: id,
            label: name,
          }))}
          placeholder="Semua"
          value={filters.accountId}
          onChange={(event) =>
            changeFilters({ ...filters, accountId: event.target.value })
          }
        />
        <Select
          disabled={categories === undefined}
          label="Kategori"
          options={(categories ?? []).map(({ id, name }) => ({
            value: id,
            label: name,
          }))}
          placeholder="Semua"
          value={filters.categoryId}
          onChange={(event) =>
            changeFilters({ ...filters, categoryId: event.target.value })
          }
        />
      </div>

      {actionError ? (
        <p className="text-sm text-danger" role="alert">
          {actionError}
        </p>
      ) : null}

      {query.isPending ? <HistorySkeleton /> : null}

      {query.isError ? (
        <EmptyState
          action={
            <Button variant="secondary" onClick={() => void query.refetch()}>
              Coba lagi
            </Button>
          }
          description="Data di perangkat belum bisa dibaca. Muat ulang aplikasi lalu coba lagi."
          title="Riwayat belum bisa dimuat"
        />
      ) : null}

      {query.data && total === 0 ? (
        filtered ? (
          <EmptyState
            action={
              <Button
                variant="secondary"
                onClick={() => changeFilters(NO_FILTER)}
              >
                Hapus filter
              </Button>
            }
            description="Tidak ada transaksi dengan akun dan kategori ini."
            title="Tidak ada yang cocok"
          />
        ) : (
          <EmptyState
            description="Catat pengeluaran pertamamu dengan tombol Catat di Beranda."
            title="Belum ada transaksi"
          />
        )
      ) : null}

      {visible.map((group) => (
        <section className="flex flex-col gap-2" key={group.date}>
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-sm font-medium text-ink-muted">
              {dayLabel(group.date, today)}
            </h2>
            {group.outflow > 0 ? (
              <p className="text-sm text-ink-muted tabular-nums">
                Keluar {formatRupiah(group.outflow)}
              </p>
            ) : null}
          </div>
          <ListGroup>
            {group.rows.map((row) => (
              <TransactionRowItem
                accountNames={accountNames}
                busy={busyId === row.id}
                categoryNames={categoryNames}
                key={row.id}
                row={row}
                onDiscard={(target) => void discard(target)}
                onFix={(target) => setSelected({ row: target, mode: 'fix' })}
                onOpen={(target) => setSelected({ row: target, mode: 'edit' })}
                onRetryDelete={(target) =>
                  void run(target.id, () => deleteTransaction(target.id))
                }
              />
            ))}
          </ListGroup>
        </section>
      ))}

      {shown < total ? (
        <Button
          fullWidth
          variant="outline"
          onClick={() => setLimit((current) => current + PAGE_SIZE)}
        >
          Tampilkan lebih banyak
        </Button>
      ) : null}

      {selected ? (
        <TransactionSheet
          accounts={accounts}
          categories={categories}
          key={`${selected.row.id}:${selected.mode}`}
          mode={selected.mode}
          row={selected.row}
          today={today}
          onClose={() => setSelected(null)}
        />
      ) : null}
    </div>
  )
}

function HistorySkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col gap-3" role="status">
      <span className="sr-only">Memuat riwayat…</span>
      {[0, 1, 2, 3].map((row) => (
        <div
          className="h-16 rounded-card bg-surface-muted motion-safe:animate-pulse"
          key={row}
        />
      ))}
    </div>
  )
}
