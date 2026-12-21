import { useState } from 'react'

import {
  BigNumber,
  Button,
  EmptyState,
  ListGroup,
  ListItem,
} from '#/components/ui'
import { cardClass, noticeClass, pageTitleClass } from '#/components/ui/cx'
import { useOnlineStatus } from '#/hooks/use-online-status'
import { ACCOUNT_TYPE_LABEL } from '#/lib/accounts/account-types'
import { AccountIcon } from '#/lib/accounts/icons'
import { useAccountBalances } from '#/lib/accounts/balances'
import { useAccounts } from '#/lib/accounts/queries'
import type { AccountDto } from '#/types/api/account'
import { formatRupiah } from '#/utils/rupiah'

import { AccountDetailSheet } from './account-detail-sheet'
import { AccountFormSheet } from './account-form-sheet'
import { AdjustBalanceSheet } from './adjust-balance-sheet'
import { TransferSheet } from './transfer-sheet'

const NOTICE_ID = 'accounts-notice'
const TRANSFER_HINT_ID = 'accounts-transfer-hint'

// Satu panel terbuka pada satu waktu. Akun dirujuk lewat `id` agar saldo di
// panel ikut berubah; `form.account: null` = akun baru.
type Panel =
  | { kind: 'detail'; accountId: string }
  | { kind: 'form'; account: AccountDto | null }
  | { kind: 'adjust'; accountId: string }
  | { kind: 'transfer' }
  | null

export function AccountsPage() {
  const online = useOnlineStatus()
  const query = useAccounts()
  const [panel, setPanel] = useState<Panel>(null)
  const [showArchived, setShowArchived] = useState(false)
  // Hasil koreksi/transfer terakhir; hilang saat panel lain dibuka.
  const [flash, setFlash] = useState<string | null>(null)

  const snapshot = query.data
  const accounts = snapshot?.accounts ?? EMPTY_ACCOUNTS
  const balances = useAccountBalances(accounts)
  const panelAccount =
    panel && 'accountId' in panel
      ? accounts.find(({ id }) => id === panel.accountId)
      : undefined

  function open(next: Panel) {
    setFlash(null)
    setPanel(next)
  }

  function recorded(message: string) {
    setPanel(null)
    setFlash(message)
  }

  // A-11: mutasi hanya online dan hanya bila daftar berasal dari server.
  const canMutate = online && snapshot?.source === 'network'
  const fromCache = snapshot?.source === 'cache'

  return (
    <div className="flex flex-1 flex-col gap-5">
      <header className="flex items-center justify-between gap-3">
        <h1 className={pageTitleClass}>Akun</h1>
        <Button
          aria-describedby={snapshot && !canMutate ? NOTICE_ID : undefined}
          disabled={!canMutate}
          onClick={() => open({ kind: 'form', account: null })}
        >
          <PlusIcon />
          Tambah akun
        </Button>
      </header>

      {snapshot && !canMutate ? (
        <div
          className={`flex flex-col items-start gap-1 ${noticeClass}`}
          id={NOTICE_ID}
          role="status"
        >
          <p>
            {online
              ? 'Server belum bisa dijangkau, jadi daftar diambil dari perangkat. Menambah dan mengubah akun dinonaktifkan sementara; koreksi saldo dan transfer tetap bisa dipakai.'
              : 'Kamu sedang offline. Daftar ini tersimpan di perangkat; menambah dan mengubah akun butuh koneksi internet, sedangkan koreksi saldo dan transfer tetap bisa dipakai.'}
          </p>
          {online && fromCache ? (
            <button
              className="-ml-1 min-h-11 rounded-full px-2 font-medium underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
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

      {flash ? (
        <p className={noticeClass} role="status">
          {flash}
        </p>
      ) : null}

      {snapshot ? (
        <AccountsContent
          accounts={snapshot.accounts}
          balances={balances}
          canMutate={canMutate}
          fromCache={fromCache}
          showArchived={showArchived}
          onAdd={() => open({ kind: 'form', account: null })}
          onSelect={(account) =>
            open({ kind: 'detail', accountId: account.id })
          }
          onToggleArchived={setShowArchived}
          onTransfer={() => open({ kind: 'transfer' })}
        />
      ) : null}

      {panel?.kind === 'detail' && panelAccount ? (
        <AccountDetailSheet
          account={panelAccount}
          balance={balances.get(panelAccount.id) ?? panelAccount.balance}
          canEdit={canMutate}
          key={panelAccount.id}
          onAdjust={() =>
            setPanel({ kind: 'adjust', accountId: panelAccount.id })
          }
          onClose={() => setPanel(null)}
          onEdit={() => setPanel({ kind: 'form', account: panelAccount })}
        />
      ) : null}

      {panel?.kind === 'adjust' && panelAccount ? (
        <AdjustBalanceSheet
          account={panelAccount}
          key={panelAccount.id}
          recordedBalance={
            balances.get(panelAccount.id) ?? panelAccount.balance
          }
          onClose={() => setPanel(null)}
          onRecorded={recorded}
        />
      ) : null}

      {panel?.kind === 'form' ? (
        <AccountFormSheet
          account={panel.account}
          key={panel.account?.id ?? 'new'}
          onClose={() => setPanel(null)}
        />
      ) : null}

      {panel?.kind === 'transfer' ? (
        <TransferSheet
          accounts={accounts}
          onClose={() => setPanel(null)}
          onRecorded={recorded}
        />
      ) : null}
    </div>
  )
}

const EMPTY_ACCOUNTS: ReadonlyArray<AccountDto> = []

interface AccountsContentProps {
  accounts: ReadonlyArray<AccountDto>
  balances: ReadonlyMap<string, number>
  canMutate: boolean
  fromCache: boolean
  showArchived: boolean
  onAdd: () => void
  onSelect: (account: AccountDto) => void
  onToggleArchived: (show: boolean) => void
  onTransfer: () => void
}

function AccountsContent({
  accounts,
  balances,
  canMutate,
  fromCache,
  showArchived,
  onAdd,
  onSelect,
  onToggleArchived,
  onTransfer,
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
  const balanceOf = (account: AccountDto) =>
    balances.get(account.id) ?? account.balance
  const total = active.reduce((sum, account) => sum + balanceOf(account), 0)
  const canTransfer = active.length >= 2

  return (
    <>
      <div className={`${cardClass} p-6`}>
        <BigNumber
          caption={`${active.length} akun aktif`}
          label="Total saldo"
          value={formatRupiah(total)}
        />
      </div>

      <div className="flex flex-col gap-2">
        <Button
          aria-describedby={canTransfer ? undefined : TRANSFER_HINT_ID}
          disabled={!canTransfer}
          fullWidth
          variant="secondary"
          onClick={onTransfer}
        >
          Transfer antar akun
        </Button>
        {canTransfer ? null : (
          <p
            className="text-center text-xs text-ink-muted"
            id={TRANSFER_HINT_ID}
          >
            Transfer butuh minimal dua akun aktif.
          </p>
        )}
      </div>

      <section className="flex flex-col gap-2">
        <h2 className="sr-only">Akun aktif</h2>
        {active.length > 0 ? (
          <AccountList
            accounts={active}
            balanceOf={balanceOf}
            onSelect={onSelect}
          />
        ) : (
          <p className="text-sm text-ink-muted">
            Semua akun sedang diarsipkan.
          </p>
        )}
        {active.length > 0 ? (
          <p className="text-xs text-ink-muted">
            Ketuk akun untuk koreksi saldo
            {canMutate ? ' atau mengubahnya' : ''}.
          </p>
        ) : null}
      </section>

      {archived.length > 0 ? (
        <>
          <label className="flex min-h-11 items-center gap-3 text-sm text-ink">
            <input
              checked={showArchived}
              className="size-5 accent-brand"
              role="switch"
              type="checkbox"
              onChange={(event) => onToggleArchived(event.target.checked)}
            />
            Tampilkan diarsipkan ({archived.length})
          </label>

          {showArchived ? (
            <section className="flex flex-col gap-2">
              <h2 className="text-sm font-medium text-ink-muted">Diarsipkan</h2>
              <AccountList
                accounts={archived}
                balanceOf={balanceOf}
                onSelect={onSelect}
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
  balanceOf,
  onSelect,
}: {
  accounts: ReadonlyArray<AccountDto>
  balanceOf: (account: AccountDto) => number
  onSelect: (account: AccountDto) => void
}) {
  return (
    <ListGroup>
      {accounts.map((account) => (
        <ListItem
          className={account.archivedAt === null ? undefined : 'opacity-70'}
          key={account.id}
          leading={
            <span className="flex size-11 items-center justify-center rounded-full bg-accent-soft text-brand">
              <AccountIcon name={account.icon} />
            </span>
          }
          subtitle={ACCOUNT_TYPE_LABEL[account.type]}
          title={account.name}
          trailing={
            <span className="font-medium text-ink">
              {formatRupiah(balanceOf(account))}
            </span>
          }
          onClick={() => onSelect(account)}
        />
      ))}
    </ListGroup>
  )
}

function AccountsSkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col gap-5" role="status">
      <span className="sr-only">Memuat akun…</span>
      <div className="flex flex-col gap-2">
        <div className="h-4 w-20 rounded-full bg-surface-muted motion-safe:animate-pulse" />
        <div className="h-9 w-48 rounded-full bg-surface-muted motion-safe:animate-pulse" />
      </div>
      <div className="flex flex-col gap-3">
        {[0, 1, 2].map((row) => (
          <div
            className="h-16 rounded-card bg-surface-muted motion-safe:animate-pulse"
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
