import { Link } from '@tanstack/react-router'

import { BigNumber, Button, EmptyState } from '#/components/ui'
import {
  cardClass,
  cx,
  focusRing,
  noticeClass,
  pageTitleClass,
} from '#/components/ui/cx'
import { useAccounts } from '#/lib/accounts/queries'
import { useAuth } from '#/lib/auth/context'
import { useCategories } from '#/lib/categories/queries'
import type { AccountDto } from '#/types/api/account'
import type { CategoryDto } from '#/types/api/category'
import { formatRupiah } from '#/utils/rupiah'

// Beranda Sprint 1: ringkasan dari data yang sudah ada (akun dan kategori).
// Batas harian (F02) baru tampil setelah engine dipakai di Sprint 2, jadi
// tidak ada angka anggaran di sini.
export function HomePage() {
  const name = useAuth((store) => store.user?.name)

  return (
    <div className="flex flex-1 flex-col gap-8">
      <header className="flex flex-col gap-1">
        <p className="text-sm text-ink-muted">Ringkasan keuanganmu</p>
        <h1 className={cx(pageTitleClass, '[overflow-wrap:anywhere]')}>
          {name ? `Halo, ${name}` : 'Halo'}
        </h1>
      </header>

      <BalanceSummary />
      <CategorySummary />
      <QuickActions />

      <p className="text-sm text-ink-muted">
        Batas harian tampil di sini setelah anggaran bulanan tersedia.
      </p>
    </div>
  )
}

function BalanceSummary() {
  const query = useAccounts()

  if (query.isPending) return <SummarySkeleton label="Memuat saldo…" />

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

  const { accounts, source } = query.data
  const active = accounts.filter(isActive)

  if (active.length === 0) {
    return (
      <div className={cardClass}>
        <EmptyState
          action={
            <Link className={linkButtonClass('primary')} to="/accounts">
              Tambah akun pertama
            </Link>
          }
          description="Tambahkan dompet, rekening bank, atau e-wallet untuk melihat total saldomu di sini."
          title="Mulai dari akun pertamamu"
        />
      </div>
    )
  }

  const total = active.reduce((sum, account) => sum + account.balance, 0)

  return (
    <section aria-label="Ringkasan saldo" className="flex flex-col gap-3">
      <div className={cx(cardClass, 'p-6')}>
        <BigNumber
          caption={`${active.length} akun aktif`}
          label="Total saldo"
          value={formatRupiah(total)}
        />
      </div>
      {source === 'cache' ? (
        <p className={noticeClass} role="status">
          Menampilkan data yang tersimpan di perangkat.
        </p>
      ) : null}
    </section>
  )
}

function CategorySummary() {
  const query = useCategories()

  if (query.isPending) return <SummarySkeleton label="Memuat kategori…" />

  if (query.isError) {
    return <p className="text-sm text-ink-muted">Kategori belum bisa dimuat.</p>
  }

  const active = query.data.categories.filter(isActive)
  const flexible = active.filter((category) => category.kind === 'flexible')

  return (
    <section aria-labelledby="home-categories" className="flex flex-col gap-3">
      <h2
        className="text-lg font-normal tracking-tight text-ink"
        id="home-categories"
      >
        Kategori aktif
      </h2>
      <dl className="grid grid-cols-2 divide-x divide-line">
        <CategoryCount
          caption="Dihitung dalam batas harian"
          count={flexible.length}
          label="Fleksibel"
        />
        <CategoryCount
          caption="Tagihan rutin"
          className="pl-6"
          count={active.length - flexible.length}
          label="Tetap"
        />
      </dl>
    </section>
  )
}

function CategoryCount({
  label,
  count,
  caption,
  className,
}: {
  label: string
  count: number
  caption: string
  className?: string
}) {
  return (
    <div className={cx('flex flex-col gap-0.5', className)}>
      <dt className="text-sm text-ink-muted">{label}</dt>
      <dd className="text-3xl font-light tracking-tight text-ink tabular-nums">
        {count}
      </dd>
      <dd className="text-xs text-ink-muted">{caption}</dd>
    </div>
  )
}

function QuickActions() {
  return (
    <nav aria-label="Aksi cepat" className="flex flex-wrap gap-3">
      <Link className={linkButtonClass('primary')} to="/accounts">
        Kelola akun
      </Link>
      <Link className={linkButtonClass('secondary')} to="/categories">
        Kelola kategori
      </Link>
    </nav>
  )
}

function SummarySkeleton({ label }: { label: string }) {
  return (
    <div aria-busy="true" className="flex flex-col gap-2" role="status">
      <span className="sr-only">{label}</span>
      <div className="h-4 w-20 rounded-full bg-surface-muted motion-safe:animate-pulse" />
      <div className="h-9 w-48 rounded-full bg-surface-muted motion-safe:animate-pulse" />
    </div>
  )
}

function isActive(item: AccountDto | CategoryDto) {
  return item.archivedAt === null
}

// Gaya `Button` untuk tautan (`<a>` tidak boleh dibungkus tombol).
function linkButtonClass(variant: 'primary' | 'secondary') {
  return cx(
    'inline-flex min-h-12 items-center justify-center rounded-full px-6 text-base font-medium transition-colors',
    focusRing,
    variant === 'primary'
      ? 'bg-brand text-brand-ink hover:bg-brand-hover'
      : 'bg-accent text-accent-ink hover:bg-accent-hover',
  )
}
