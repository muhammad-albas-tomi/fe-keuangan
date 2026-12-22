import { useState } from 'react'

import { BudgetSummaryCard } from '#/components/budget'
import {
  Button,
  EmptyState,
  ListGroup,
  ListItem,
  StatusBadge,
} from '#/components/ui'
import { noticeClass, pageTitleClass } from '#/components/ui/cx'
import { useAuth } from '#/lib/auth/context'
import { defaultAllocations, envelopeUsage } from '#/lib/budgets/envelope'
import { mapBudgetError } from '#/lib/budgets/errors'
import { useBudget } from '#/lib/budgets/queries'
import { useCategories } from '#/lib/categories/queries'
import { findPrimaryGoal } from '#/lib/goals/select'
import { useGoals } from '#/lib/goals/queries'
import { useTransactionsView } from '#/lib/transactions/queries'
import { toLocalDate } from '#/shared/budget-engine/budget-engine'
import type { BudgetDto } from '#/types/api/budget'
import { formatRupiah } from '#/utils/rupiah'

import { AllocationSheet, MoveAllocationSheet } from './allocation-sheets'
import { buildBudgetView, formatPeriod } from './budget-view'
import { EnvelopeSection } from './envelope-section'
import { buildEnvelopeRows, sumAllocations } from './envelopes'
import type { EnvelopeRow } from './envelopes'
import { FixedItemsSheet, IncomeSheet } from './period-sheets'

type Editor = null | 'income' | 'fixed' | 'move' | { allocation: EnvelopeRow }

export function BudgetPage() {
  const user = useAuth((store) => store.user)
  const budgetQuery = useBudget()
  const categoriesQuery = useCategories()
  const goalsQuery = useGoals()
  const transactionsQuery = useTransactionsView()
  const [editor, setEditor] = useState<Editor>(null)

  // Keluar atau hapus akun sedang berlangsung: layar akan dimuat ulang.
  if (!user) return null

  const { readOnly } = budgetQuery

  if (budgetQuery.isPending) {
    return (
      <p className="py-10 text-center text-sm text-ink-muted" role="status">
        Memuat anggaran…
      </p>
    )
  }

  if (budgetQuery.isError) {
    return (
      <EmptyState
        action={
          <Button onClick={() => void budgetQuery.refetch()}>Coba lagi</Button>
        }
        description={mapBudgetError(budgetQuery.error).form}
        title="Anggaran tidak bisa dimuat"
      />
    )
  }

  const budget = budgetQuery.data.budget
  const categories = categoriesQuery.data?.categories
  const today = toLocalDate({
    instant: new Date().toISOString(),
    timeZone: user.timezone,
  })

  const sheets = (
    <>
      {editor === 'income' ? (
        <IncomeSheet budget={budget} onClose={() => setEditor(null)} />
      ) : null}
      {editor === 'fixed' && budget ? (
        <FixedItemsSheet
          budget={budget}
          categories={categories}
          categoriesFailed={categoriesQuery.isError}
          onClose={() => setEditor(null)}
        />
      ) : null}
    </>
  )

  if (budget === null) {
    return (
      <div className="flex flex-1 flex-col gap-5">
        <h1 className={pageTitleClass}>Anggaran</h1>
        {readOnly ? <ReadOnlyNotice /> : null}
        <EmptyState
          action={
            <Button disabled={readOnly} onClick={() => setEditor('income')}>
              Isi pemasukan
            </Button>
          }
          description="Isi pemasukan bulanan untuk melihat dana fleksibel, batas harian, dan mengatur jatah per kategori."
          title="Belum ada anggaran"
        />
        {sheets}
      </div>
    )
  }

  const view = buildBudgetView({
    budget,
    primaryGoal: goalsQuery.data
      ? findPrimaryGoal(goalsQuery.data.goals)
      : null,
    categories,
    rows: transactionsQuery.data,
    today,
    periodStartDay: user.periodStartDay,
  })
  const { period } = view
  const loadingSpending =
    transactionsQuery.isPending ||
    categoriesQuery.isPending ||
    (period.projected && goalsQuery.isPending)

  // Periode proyeksi belum ada di server: jatahnya = default kategori (§3.5).
  const allocations = period.projected
    ? defaultAllocations(categories ?? [])
    : budget.allocations
  const total = period.projected
    ? sumAllocations(allocations)
    : budget.allocationTotal
  const overAllocated =
    view.fund !== null &&
    (period.projected ? total > Math.max(view.fund, 0) : budget.overAllocated)
  const envelopeRows = buildEnvelopeRows(categories ?? [], allocations)
  // Terpakai per amplop (F06-4); kosong selama kategori/transaksi belum terbaca.
  const usage = new Map(
    categories && transactionsQuery.data
      ? envelopeUsage({
          allocations,
          categories,
          rows: transactionsQuery.data,
          period: { start: period.start, today },
        }).map((item) => [item.categoryId, item])
      : [],
  )
  const sheetAllocation =
    typeof editor === 'object' && editor !== null ? editor.allocation : null

  return (
    <div className="flex flex-1 flex-col gap-6">
      <header className="flex flex-col gap-2">
        <h1 className={pageTitleClass}>Anggaran</h1>
        <p className="flex flex-wrap items-center gap-2 text-sm text-ink-muted">
          <span>
            {formatPeriod(period.start, period.end)} · {period.totalDays} hari
          </span>
          {view.transition ? (
            <StatusBadge tone="warn">Periode transisi</StatusBadge>
          ) : null}
        </p>
        {view.transition ? (
          <p className="text-sm text-ink-muted">
            Tanggal mulai periode diganti, jadi periode ini {period.totalDays}{' '}
            hari. Periode berikutnya kembali normal.
          </p>
        ) : null}
      </header>

      {readOnly ? <ReadOnlyNotice /> : null}
      {period.projected ? (
        <p className={noticeClass} role="status">
          Periode ini belum dibuat di server. Angka di bawah perkiraan dari
          anggaran terakhir dan diganti data server setelah online.
        </p>
      ) : null}

      <BudgetSummaryCard
        dailyLimit={view.daily?.limit ?? null}
        flexibleFund={view.fund}
        fixedTotal={budget.fixedTotal}
        income={budget.income}
        loading={loadingSpending}
        projected={period.projected}
        savingsTarget={view.savings}
        status={view.daily?.status ?? null}
      />

      <PeriodSection
        budget={budget}
        readOnly={readOnly}
        savings={view.savings}
        title={period.projected ? 'Periode berikutnya' : 'Periode ini'}
        onEditFixed={() => setEditor('fixed')}
        onEditIncome={() => setEditor('income')}
      />

      <EnvelopeSection
        categories={
          categories ? 'ready' : categoriesQuery.isError ? 'failed' : 'loading'
        }
        fund={view.fund}
        overAllocated={overAllocated}
        projected={period.projected}
        readOnly={readOnly}
        rows={envelopeRows}
        total={total}
        usage={usage}
        onMove={() => setEditor('move')}
        onSelect={(row) => setEditor({ allocation: row })}
      />

      {sheets}
      {sheetAllocation && view.fund !== null ? (
        <AllocationSheet
          fund={view.fund}
          key={sheetAllocation.categoryId}
          row={sheetAllocation}
          total={total}
          onClose={() => setEditor(null)}
        />
      ) : null}
      {editor === 'move' ? (
        <MoveAllocationSheet
          rows={envelopeRows}
          onClose={() => setEditor(null)}
        />
      ) : null}
    </div>
  )
}

function ReadOnlyNotice() {
  return (
    <p className={noticeClass} role="status">
      Mode baca-saja. Pemasukan, tagihan, dan jatah bisa diubah setelah kembali
      online.
    </p>
  )
}

interface PeriodSectionProps {
  budget: BudgetDto
  savings: number
  title: string
  readOnly: boolean
  onEditIncome: () => void
  onEditFixed: () => void
}

function PeriodSection({
  budget,
  savings,
  title,
  readOnly,
  onEditIncome,
  onEditFixed,
}: PeriodSectionProps) {
  const count = budget.fixedItems.length

  return (
    <section aria-labelledby="budget-period" className="flex flex-col gap-3">
      <h2
        className="text-lg font-normal tracking-tight text-ink"
        id="budget-period"
      >
        {title}
      </h2>
      <ListGroup>
        <ListItem
          title="Pemasukan"
          trailing={
            budget.income === null ? (
              <span className="text-ink-muted">Belum diisi</span>
            ) : (
              formatRupiah(budget.income)
            )
          }
          onClick={readOnly ? undefined : onEditIncome}
        />
        <ListItem
          subtitle={count === 0 ? 'Belum ada tagihan' : `${count} tagihan`}
          title="Tagihan tetap"
          trailing={formatRupiah(budget.fixedTotal)}
          onClick={readOnly ? undefined : onEditFixed}
        />
        <ListItem
          subtitle="Dari target tabungan utama"
          title="Tabungan"
          trailing={formatRupiah(savings)}
        />
      </ListGroup>
      {budget.savingsRejected ? (
        <p className={noticeClass} role="status">
          Target tabungan melebihi sisa pemasukan setelah tagihan
          {budget.maxRealistic === null
            ? ''
            : ` (maksimal ${formatRupiah(budget.maxRealistic)} per bulan)`}
          . Ubah target atau pemasukan.
        </p>
      ) : null}
      {readOnly ? null : (
        <p className="text-xs text-ink-muted">
          Ketuk pemasukan atau tagihan untuk mengubahnya.
        </p>
      )}
    </section>
  )
}
