import { BigNumber, Button, StatusBadge } from '#/components/ui'
import { cardClass, cx } from '#/components/ui/cx'
import { ONBOARDING_STEP_NAME } from '#/lib/onboarding/progress'
import type {
  OnboardingProgress,
  OnboardingStep,
} from '#/lib/onboarding/progress'
import type { OnboardingSummary } from '#/lib/onboarding/summary'
import { formatRupiah } from '#/utils/rupiah'

import { StepFrame } from './step-frame'

export interface SummaryStepProps {
  summary: OnboardingSummary
  progress: OnboardingProgress
  accountCount: number
  accountTotal: number
  pending: boolean
  onStart: () => void
  onEdit: (step: OnboardingStep) => void
}

/** Ringkasan F dan B_h dari engine klien sebelum "Mulai" (F02-3). */
export function SummaryStep({
  summary,
  progress,
  accountCount,
  accountTotal,
  pending,
  onStart,
  onEdit,
}: SummaryStepProps) {
  const missing = ([1, 2, 3, 4] as const).filter(
    (step) => !progress.done[step] && !(step === 1 && !summary.ready),
  )

  return (
    <StepFrame
      description={
        summary.ready
          ? 'Begini hitungan awal bulanmu. Semua bisa diubah kapan saja.'
          : undefined
      }
      pending={pending}
      submitLabel="Mulai"
      title="Siap mulai"
      onSubmit={onStart}
    >
      {summary.ready ? (
        <ReadySummary
          accountCount={accountCount}
          accountTotal={accountTotal}
          summary={summary}
          onEdit={onEdit}
        />
      ) : (
        <div className={cx(cardClass, 'flex flex-col items-start gap-3 p-6')}>
          <StatusBadge tone="warn">Batas harian belum tersedia</StatusBadge>
          <p className="text-sm text-ink-muted">
            Isi pemasukan bulananmu agar batas harian bisa dihitung. Kamu tetap
            bisa mencatat transaksi sekarang.
          </p>
          <Button variant="secondary" onClick={() => onEdit(1)}>
            Isi pemasukan
          </Button>
        </div>
      )}

      {missing.length > 0 ? (
        <p className="text-sm text-ink-muted">
          Belum diisi:{' '}
          {missing.map((step) => ONBOARDING_STEP_NAME[step]).join(', ')}. Bisa
          dilengkapi nanti dari Beranda dan menu lain.
        </p>
      ) : null}
    </StepFrame>
  )
}

function ReadySummary({
  summary,
  accountCount,
  accountTotal,
  onEdit,
}: {
  summary: Extract<OnboardingSummary, { ready: true }>
  accountCount: number
  accountTotal: number
  onEdit: (step: OnboardingStep) => void
}) {
  return (
    <>
      <div className={cx(cardClass, 'p-6')}>
        <BigNumber
          caption={`Berlaku ${summary.daysLeft} hari sampai akhir periode`}
          label="Batas harian hari ini"
          unit="/ hari"
          value={formatRupiah(Math.max(summary.dailyLimit, 0))}
        />
      </div>

      {summary.rejected ? (
        <div
          className="flex flex-col items-start gap-2 rounded-control bg-warn-soft px-4 py-3 text-sm text-warn-ink"
          role="alert"
        >
          <p>
            Target tabungan lebih besar dari pemasukan dikurangi tagihan.
            Maksimal {formatRupiah(summary.maxRealistic)} per bulan.
          </p>
          <Button variant="outline" onClick={() => onEdit(3)}>
            Ubah target
          </Button>
        </div>
      ) : null}

      <dl className={cx(cardClass, 'flex flex-col px-5')}>
        <Row label="Pemasukan" value={formatRupiah(summary.income)} />
        <Row
          label="Tagihan tetap"
          value={`− ${formatRupiah(summary.fixedTotal)}`}
        />
        <Row
          label={
            summary.goalName ? `Tabungan: ${summary.goalName}` : 'Tabungan'
          }
          value={`− ${formatRupiah(summary.savings)}`}
        />
        <Row
          emphasis
          label="Dana fleksibel bulan ini"
          value={formatRupiah(summary.flexibleFund)}
        />
      </dl>

      {accountCount > 0 ? (
        <p className="text-sm text-ink-muted">
          {accountCount} akun dengan total saldo awal{' '}
          <span className="font-medium text-ink">
            {formatRupiah(accountTotal)}
          </span>
          .
        </p>
      ) : null}
    </>
  )
}

function Row({
  label,
  value,
  emphasis = false,
}: {
  label: string
  value: string
  emphasis?: boolean
}) {
  return (
    <div
      className={cx(
        'flex items-baseline justify-between gap-3 border-b border-line py-4 last:border-b-0',
        emphasis && 'font-medium',
      )}
    >
      <dt className={emphasis ? 'text-ink' : 'text-sm text-ink-muted'}>
        {label}
      </dt>
      <dd className="text-ink tabular-nums">{value}</dd>
    </div>
  )
}
