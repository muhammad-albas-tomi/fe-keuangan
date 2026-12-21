import { useState } from 'react'

import { Button, EmptyState, ListItem } from '#/components/ui'
import { useOnlineStatus } from '#/hooks/use-online-status'
import { ACCOUNT_TYPE_LABEL } from '#/lib/accounts/account-types'
import { AccountIcon } from '#/lib/accounts/icons'
import { useAccounts } from '#/lib/accounts/queries'
import type { AccountDto } from '#/types/api/account'
import { formatRupiah } from '#/utils/rupiah'

import { AccountFormSheet } from './account-form-sheet'

const NOTICE_ID = 'accounts-notice'

// `'new'` = form akun baru; `AccountDto` = form ubah; `null` = tertutup.
type Editing = AccountDto | 'new' | null

export function AccountsPage() {
  const online = useOnlineStatus()
  const query = useAccounts()
  const [editing, setEditing] = useState<Editing>(null)
  const [showArchived, setShowArchived] = useState(false)

  const snapshot = query.data
  // A-11: mutasi hanya online dan hanya bila daftar berasal dari server.
  const canMutate = online && snapshot?.source === 'network'
  const fromCache = snapshot?.source === 'cache'

  return (
    <div className="flex flex-1 flex-col gap-5">
      <header className="flex items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">Akun</h1>
        <Button
          aria-describedby={snapshot && !canMutate ? NOTICE_ID : undefined}
          disabled={!canMutate}
          onClick={() => setEditing('new')}
        >
          <PlusIcon />
          Tambah akun
        </Button>
      </header>

      {snapshot && !canMutate ? (
        <div
          className="flex flex-col items-start gap-1 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900"
          id={NOTICE_ID}
          role="status"
        >
          <p>
            {online
              ? 'Server belum bisa dijangkau, jadi daftar diambil dari perangkat. Menambah dan mengubah akun dinonaktifkan sementara.'
              : 'Kamu sedang offline. Daftar ini tersimpan di perangkat; menambah dan mengubah akun butuh koneksi internet.'}
          </p>
          {online && fromCache ? (
            <button
              className="-ml-1 min-h-11 rounded-lg px-1 font-medium underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
              type="button"
              onClick={() => void query.refetch()}
            >
              Coba lagi
            </button>
          ) : null}
        </div>
      ) : null}

      {query.isPending ? <AccountsSkeleton /> : null}

      {query.isError ? (
        <EmptyState
          action={
            <Button variant="secondary" onClick={() => void query.refetch()}>
              Coba lagi
            </Button>
          }
          description="Periksa koneksi internet, lalu muat ulang."
          title="Akun belum bisa dimuat"
        />
      ) : null}

      {snapshot ? (
        <AccountsContent
          accounts={snapshot.accounts}
          canMutate={canMutate}
          fromCache={fromCache}
          showArchived={showArchived}
          onAdd={() => setEditing('new')}
          onSelect={setEditing}
          onToggleArchived={setShowArchived}
        />
      ) : null}

      {editing ? (
        <AccountFormSheet
          account={editing === 'new' ? null : editing}
          key={editing === 'new' ? 'new' : editing.id}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </div>
  )
}

interface AccountsContentProps {
  accounts: ReadonlyArray<AccountDto>
  canMutate: boolean
  fromCache: boolean
  showArchived: boolean
  onAdd: () => void
  onSelect: (account: AccountDto) => void
  onToggleArchived: (show: boolean) => void
}

function AccountsContent({
  accounts,
  canMutate,
  fromCache,
  showArchived,
  onAdd,
  onSelect,
  onToggleArchived,
}: AccountsContentProps) {
  if (accounts.length === 0) {
    return fromCache ? (
      <EmptyState
        description="Sambungkan ke internet sekali untuk memuat daftar akun ke perangkat ini."
        title="Belum ada data tersimpan"
      />
    ) : (
      <EmptyState
        action={
          <Button disabled={!canMutate} onClick={onAdd}>
            Tambah akun
          </Button>
        }
        description="Tambahkan dompet, rekening bank, atau e-wallet untuk mulai mencatat."
        title="Belum ada akun"
      />
    )
  }

  const active = accounts.filter((account) => account.archivedAt === null)
  const archived = accounts.filter((account) => account.archivedAt !== null)
  const total = active.reduce((sum, account) => sum + account.balance, 0)

  return (
    <>
      <div>
        <p className="text-sm text-slate-500">Total saldo</p>
        <p className="text-3xl font-semibold tracking-tight tabular-nums">
          {formatRupiah(total)}
        </p>
        <p className="text-sm text-slate-500">{active.length} akun aktif</p>
      </div>

      <section className="flex flex-col gap-1">
        <h2 className="sr-only">Akun aktif</h2>
        {active.length > 0 ? (
          <AccountList
            accounts={active}
            onSelect={canMutate ? onSelect : undefined}
          />
        ) : (
          <p className="text-sm text-slate-600">
            Semua akun sedang diarsipkan.
          </p>
        )}
        {canMutate && active.length > 0 ? (
          <p className="text-xs text-slate-500">
            Ketuk akun untuk mengubahnya.
          </p>
        ) : null}
      </section>

      {archived.length > 0 ? (
        <>
          <label className="flex min-h-11 items-center gap-3 text-sm text-slate-700">
            <input
              checked={showArchived}
              className="size-5 accent-teal-700"
              role="switch"
              type="checkbox"
              onChange={(event) => onToggleArchived(event.target.checked)}
            />
            Tampilkan diarsipkan ({archived.length})
          </label>

          {showArchived ? (
            <section className="flex flex-col gap-1">
              <h2 className="text-sm font-medium text-slate-500">Diarsipkan</h2>
              <AccountList
                accounts={archived}
                onSelect={canMutate ? onSelect : undefined}
              />
            </section>
          ) : null}
        </>
      ) : null}
    </>
  )
}

function AccountList({
  accounts,
  onSelect,
}: {
  accounts: ReadonlyArray<AccountDto>
  onSelect?: (account: AccountDto) => void
}) {
  return (
    <ul className="-mx-4 border-y border-slate-100">
      {accounts.map((account) => (
        <ListItem
          className={account.archivedAt === null ? undefined : 'opacity-70'}
          key={account.id}
          leading={
            <span className="flex size-10 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
              <AccountIcon name={account.icon} />
            </span>
          }
          subtitle={ACCOUNT_TYPE_LABEL[account.type]}
          title={account.name}
          trailing={
            <span className="font-medium text-slate-900">
              {formatRupiah(account.balance)}
            </span>
          }
          onClick={onSelect ? () => onSelect(account) : undefined}
        />
      ))}
    </ul>
  )
}

function AccountsSkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col gap-5" role="status">
      <span className="sr-only">Memuat akun…</span>
      <div className="flex flex-col gap-2">
        <div className="h-4 w-20 rounded bg-slate-100 motion-safe:animate-pulse" />
        <div className="h-9 w-48 rounded bg-slate-100 motion-safe:animate-pulse" />
      </div>
      <div className="flex flex-col gap-3">
        {[0, 1, 2].map((row) => (
          <div
            className="h-14 rounded-lg bg-slate-100 motion-safe:animate-pulse"
            key={row}
          />
        ))}
      </div>
    </div>
  )
}

function PlusIcon() {
  return (
    <svg
      aria-hidden="true"
      className="size-4"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeWidth="2"
      viewBox="0 0 24 24"
    >
      <path d="M12 5v14M5 12h14" />
    </svg>
  )
}
