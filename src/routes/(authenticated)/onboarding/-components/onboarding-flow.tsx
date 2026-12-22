import { useNavigate } from '@tanstack/react-router'
import { useState } from 'react'

import { dismissOnboarding } from '#/lib/onboarding/dismissed'
import type { OnboardingData } from '#/lib/onboarding/queries'
import type { OnboardingStep } from '#/lib/onboarding/progress'
import { buildOnboardingSummary } from '#/lib/onboarding/summary'
import type { LocalDate } from '#/shared/budget-engine/budget-engine'

import { OnboardingHeader } from './step-frame'
import { StepAccounts } from './step-accounts'
import { StepFixed } from './step-fixed'
import { StepGoal } from './step-goal'
import { StepIncome } from './step-income'
import { SummaryStep } from './summary-step'

type Position = OnboardingStep | 'summary'

export interface OnboardingFlowProps {
  data: Extract<OnboardingData, { status: 'ready' }>
  today: LocalDate
  periodStartDay: number
}

/**
 * Alur 4 langkah + ringkasan. Mulai dari langkah pertama yang datanya kosong
 * (A-29); bila semuanya terisi langsung ke ringkasan.
 */
export function OnboardingFlow({
  data,
  today,
  periodStartDay,
}: OnboardingFlowProps) {
  const navigate = useNavigate()
  const [position, setPosition] = useState<Position>(
    () => data.progress.nextStep ?? 'summary',
  )
  const [leaving, setLeaving] = useState(false)
  const { budget, goals, accounts, progress } = data

  function forward(from: OnboardingStep) {
    setPosition(from === 4 ? 'summary' : ((from + 1) as OnboardingStep))
  }

  function back() {
    setPosition((current) =>
      current === 'summary'
        ? 4
        : current === 1
          ? 1
          : ((current - 1) as OnboardingStep),
    )
  }

  // Setiap jalan keluar (Mulai atau tutup) menulis penanda per perangkat,
  // supaya Beranda tidak membuka ulang onboarding (K-7, A-29).
  async function leave() {
    setLeaving(true)

    try {
      await dismissOnboarding()
    } finally {
      await navigate({ to: '/', replace: true })
    }
  }

  const activeAccounts = accounts.filter(
    (account) => account.archivedAt === null,
  )

  return (
    <div className="flex flex-1 flex-col gap-2">
      <OnboardingHeader
        step={position === 'summary' ? null : position}
        onBack={back}
        onClose={() => void leave()}
      />

      {position === 1 ? (
        <StepIncome
          budget={budget}
          onDone={() => forward(1)}
          onSkip={() => forward(1)}
        />
      ) : null}
      {position === 2 ? (
        <StepFixed
          budget={budget}
          onDone={() => forward(2)}
          onSkip={() => forward(2)}
        />
      ) : null}
      {position === 3 ? (
        <StepGoal
          budget={budget}
          goals={goals}
          periodStartDay={periodStartDay}
          today={today}
          onDone={() => forward(3)}
          onSkip={() => forward(3)}
        />
      ) : null}
      {position === 4 ? (
        <StepAccounts
          accounts={accounts}
          onDone={() => forward(4)}
          onSkip={() => forward(4)}
        />
      ) : null}
      {position === 'summary' ? (
        <SummaryStep
          accountCount={activeAccounts.length}
          accountTotal={activeAccounts.reduce(
            (sum, account) => sum + account.openingBalance,
            0,
          )}
          pending={leaving}
          progress={progress}
          summary={buildOnboardingSummary({
            budget,
            goals,
            today,
            periodStartDay,
          })}
          onEdit={setPosition}
          onStart={() => void leave()}
        />
      ) : null}
    </div>
  )
}
