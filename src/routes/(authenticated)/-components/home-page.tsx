import { Link, useNavigate, useSearch } from '@tanstack/react-router'
import { useEffect, useState } from 'react'

import { Button } from '#/components/ui'
import {
  cardClass,
  cx,
  focusRing,
  noticeClass,
  pageTitleClass,
} from '#/components/ui/cx'
import { useOnlineStatus } from '#/hooks/use-online-status'
import { useAuth } from '#/lib/auth/context'
import type { DailyLimitView } from '#/lib/budgets/daily-limit'
import { useServerDailyLimit } from '#/lib/daily-limit/server'
import { useDailyLimit } from '#/lib/daily-limit/use-daily-limit'
import { useHistoryReady } from '#/lib/daily-limit/use-history-ready'
import type { DailyLimitDto } from '#/types/api/daily-limit'

import { AdviceCard } from './advice-card'
import { BalanceSummary } from './balance-summary'
import {
  DailyLimitCard,
  DailyLimitError,
  DailyLimitSkeleton,
  NoIncomeCard,
} from './daily-limit-card'
import { PrimaryGoalCard } from './primary-goal-card'
import { RecentTransactions } from './recent-transactions'
import { RecordSheet } from './record-sheet'
import { UpcomingBillsCard } from './upcoming-bills-card'
import { useAutoOpenOnboarding } from './use-auto-open-onboarding'
import { YesterdaySummary } from './yesterday-summary'

function toView(dto: DailyLimitDto): DailyLimitView {
  return {
    limit: dto.limit,
    remainingToday: dto.remainingToday,
    remainingPeriod: dto.remainingPeriod,
    status: dto.status,
    initialPlan: dto.initialPlan,
    daysLeft: dto.daysLeft,
    projected: false,
  }
}

/**
 * Beranda (F02-3, F05-3, F05-4, F05-7, F09, F10): B_h hari ini sebagai angka
 * terbesar berwarna status, lalu saran, tagihan, ringkasan kemarin, target
 * utama, total saldo, lima transaksi terakhir, tautan Laporan, dan tombol
 * Catat yang membuka form di sheet. Angka utama dibaca dari penyimpanan
 * perangkat, jadi tetap tampil offline dan berubah seketika setelah mencatat.
 * Kartu tambahan tidak menahan kartu batas harian dan tidak memakai kerangka:
 * tanpa data, kartu tidak tampil.
 *
 * Pengecualian (T7): selama riwayat belum ditarik penuh (perangkat baru) dan
 * online, angka kartu batas harian diambil dari `GET /daily-limit`; begitu
 * riwayat siap, kembali ke hitungan lokal yang sudah terhitung di latar.
 */
export function HomePage() {
  const name = useAuth((store) => store.user?.name)
  const { aksi } = useSearch({ from: '/(authenticated)/' })
  const navigate = useNavigate()
  const [recordOpen, setRecordOpen] = useState(aksi === 'catat')
  const online = useOnlineStatus()
  const dailyLimit = useDailyLimit()
  const historyReady = useHistoryReady()
  const serverFallback = !historyReady && online
  const server = useServerDailyLimit({ enabled: serverFallback })
  // Hanya hasil untuk hari ini menurut sesi: dekat tengah malam zona server
  // bisa berbeda (D-06), dan angka hari lain tidak boleh tampil sebagai hari ini.
  const serverDto =
    serverFallback && server.data?.dailyLimit.date === dailyLimit.today
      ? server.data.dailyLimit
      : undefined

  // `?aksi=catat` (shortcut PWA) membuka form lalu dihapus dari URL, supaya
  // memuat ulang atau kembali tidak membukanya lagi.
  useEffect(() => {
    if (aksi !== 'catat') return

    setRecordOpen(true)
    void navigate({ to: '/', search: {}, replace: true })
  }, [aksi, navigate])

  useAutoOpenOnboarding(recordOpen || aksi === 'catat')

  const { view, budget, spending } = dailyLimit

  return (
    <div className="flex flex-1 flex-col gap-6">
      <header className="flex flex-col gap-1">
        <p className="text-sm text-ink-muted">Ringkasan keuanganmu</p>
        <h1 className={cx(pageTitleClass, '[overflow-wrap:anywhere]')}>
          {name ? `Halo, ${name}` : 'Halo'}
        </h1>
      </header>

      {dailyLimit.isPending ? (
        <DailyLimitSkeleton />
      ) : dailyLimit.isError ? (
        <DailyLimitError onRetry={dailyLimit.refetch} />
      ) : view && budget ? (
        serverDto ? (
          <DailyLimitCard
            fromServer
            spentToday={serverDto.spentToday}
            view={toView(serverDto)}
          />
        ) : (
          <DailyLimitCard spentToday={spending.spentToday} view={view} />
        )
      ) : (
        <NoIncomeCard />
      )}

      {historyReady ? null : (
        <p className={noticeClass} role="status">
          {serverDto
            ? 'Riwayat transaksi masih disinkronkan, saldo bisa berubah.'
            : 'Riwayat transaksi masih disinkronkan, saldo dan batas harian bisa berubah.'}
        </p>
      )}

      <AdviceCard today={dailyLimit.today} />

      <UpcomingBillsCard />

      <YesterdaySummary today={dailyLimit.today} />

      <PrimaryGoalCard />

      <BalanceSummary />

      <RecentTransactions today={dailyLimit.today} />

      <Link
        className={cx(
          cardClass,
          'flex min-h-16 items-center justify-between gap-3 px-5 py-4',
          focusRing,
        )}
        to="/reports"
      >
        <span className="flex min-w-0 flex-col">
          <span className="text-base font-medium text-ink">Laporan</span>
          <span className="text-sm text-ink-muted">
            Ringkasan pemasukan dan pengeluaran tiap bulan
          </span>
        </span>
        <svg
          aria-hidden="true"
          className="size-5 shrink-0 text-ink-muted"
          fill="none"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="2"
          viewBox="0 0 24 24"
        >
          <path d="m9 6 6 6-6 6" />
        </svg>
      </Link>

      <Button
        aria-label="Catat transaksi"
        className="sticky bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-10 mt-auto self-end ring-4 ring-canvas"
        onClick={() => setRecordOpen(true)}
      >
        <svg
          aria-hidden="true"
          className="size-5"
          fill="none"
          stroke="currentColor"
          strokeLinecap="round"
          strokeWidth="2"
          viewBox="0 0 24 24"
        >
          <path d="M12 5v14M5 12h14" />
        </svg>
        Catat
      </Button>

      <RecordSheet
        open={recordOpen}
        today={dailyLimit.today}
        onClose={() => setRecordOpen(false)}
      />
    </div>
  )
}
