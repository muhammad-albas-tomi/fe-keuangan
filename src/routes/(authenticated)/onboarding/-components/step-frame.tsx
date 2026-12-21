import { useId } from 'react'
import type { FormEvent, ReactNode } from 'react'

import { Button } from '#/components/ui'
import { cx, focusRing, pageTitleClass } from '#/components/ui/cx'
import { ONBOARDING_STEPS } from '#/lib/onboarding/progress'
import type { OnboardingStep } from '#/lib/onboarding/progress'

const iconButtonClass = cx(
  'inline-flex size-11 items-center justify-center rounded-full text-ink transition-colors hover:bg-surface-muted',
  focusRing,
)

/**
 * Kepala layar langkah: tombol kembali (langkah 1: tutup) di kiri dan
 * penanda "n/4" di kanan atas. `step` null = layar ringkasan.
 */
export function OnboardingHeader({
  step,
  onBack,
  onClose,
}: {
  step: OnboardingStep | null
  onBack: () => void
  onClose: () => void
}) {
  const closing = step === 1

  return (
    <header className="flex items-center justify-between">
      <button
        aria-label={closing ? 'Tutup' : 'Kembali'}
        className={iconButtonClass}
        type="button"
        onClick={closing ? onClose : onBack}
      >
        <svg
          aria-hidden="true"
          className="size-5"
          fill="none"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="2"
          viewBox="0 0 24 24"
        >
          {closing ? (
            <path d="M6 6l12 12M18 6 6 18" />
          ) : (
            <path d="m15 5-7 7 7 7" />
          )}
        </svg>
      </button>
      {step === null ? (
        <p className="text-sm text-ink-muted">Ringkasan</p>
      ) : (
        <p
          aria-label={`Langkah ${step} dari ${ONBOARDING_STEPS.length}`}
          className="text-ink"
        >
          <span className="text-lg">{step}</span>
          <span className="text-xs text-ink-muted">
            /{ONBOARDING_STEPS.length}
          </span>
        </p>
      )}
    </header>
  )
}

export interface StepFrameProps {
  title: string
  description?: ReactNode
  children: ReactNode
  /** Teks tombol utama; default "Lanjut". */
  submitLabel?: string
  pending?: boolean
  disabled?: boolean
  onSubmit: () => void
  /** Bila ada, tombol "Lewati" tampil di bawah tombol utama. */
  onSkip?: () => void
  skipLabel?: string
  /** Galat tingkat langkah (mis. gagal simpan), tampil di atas tombol. */
  error?: string
}

/**
 * Bingkai satu langkah: judul di tengah, isian, tombol pill hijau lebar penuh
 * di bawah dan "Lewati" sebagai aksi sekunder.
 */
export function StepFrame({
  title,
  description,
  children,
  submitLabel = 'Lanjut',
  pending = false,
  disabled = false,
  onSubmit,
  onSkip,
  skipLabel = 'Lewati',
  error,
}: StepFrameProps) {
  const titleId = useId()

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    onSubmit()
  }

  return (
    <form
      aria-labelledby={titleId}
      className="flex flex-1 flex-col gap-8"
      noValidate
      onSubmit={handleSubmit}
    >
      <div className="flex flex-col items-center gap-2 pt-4 text-center">
        <h1 className={cx(pageTitleClass, 'text-balance')} id={titleId}>
          {title}
        </h1>
        {description ? (
          <p className="text-sm text-balance text-ink-muted">{description}</p>
        ) : null}
      </div>

      <div className="flex flex-col gap-6">{children}</div>

      <div className="mt-auto flex flex-col gap-2 pt-2">
        {error ? (
          <p className="text-center text-sm text-danger" role="alert">
            {error}
          </p>
        ) : null}
        <Button
          disabled={disabled}
          fullWidth
          loading={pending}
          loadingText="Menyimpan…"
          type="submit"
        >
          {submitLabel}
        </Button>
        {onSkip ? (
          <Button disabled={pending} fullWidth variant="ghost" onClick={onSkip}>
            {skipLabel}
          </Button>
        ) : null}
      </div>
    </form>
  )
}
