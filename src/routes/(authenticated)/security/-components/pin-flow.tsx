import { useState } from 'react'

import { PinPad } from '#/components/lock'
import { Button } from '#/components/ui'
import { MAX_PIN_ATTEMPTS, setPin, verifyPin } from '#/lib/lock/pin'

export type PinFlowMode = 'create' | 'change'

type Step = 'current' | 'new' | 'confirm'

interface PinFlowProps {
  mode: PinFlowMode
  /** PIN baru sudah tersimpan. */
  onDone: () => void
  onCancel?: () => void
}

const STEPS: Record<PinFlowMode, ReadonlyArray<Step>> = {
  create: ['new', 'confirm'],
  change: ['current', 'new', 'confirm'],
}

const STEP_LABEL: Record<PinFlowMode, Record<Step, string>> = {
  create: {
    current: 'Masukkan PIN',
    new: 'Buat PIN 6 digit',
    confirm: 'Ulangi PIN',
  },
  change: {
    current: 'Masukkan PIN lama',
    new: 'Masukkan PIN baru',
    confirm: 'Ulangi PIN baru',
  },
}

const SAVE_ERROR = 'PIN tidak bisa diproses di perangkat ini. Coba lagi.'
const LOCKED_ERROR =
  'PIN salah terlalu sering. Keluar lalu masuk lagi untuk memakai PIN.'

/**
 * Alur dua/tiga langkah: (PIN lama →) PIN baru → ulangi PIN baru. PIN lama
 * diperiksa lewat `verifyPin`, jadi salah di sini ikut dihitung ke batas 5×.
 */
export function PinFlow({ mode, onDone, onCancel }: PinFlowProps) {
  const steps = STEPS[mode]
  const [stepIndex, setStepIndex] = useState(0)
  const [firstPin, setFirstPin] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [locked, setLocked] = useState(false)
  const step = steps[stepIndex]

  async function checkCurrent(pin: string) {
    setBusy(true)

    try {
      const result = await verifyPin(pin)

      if (result.ok) {
        setStepIndex((index) => index + 1)
      } else if (result.reason === 'wrong') {
        const remaining = MAX_PIN_ATTEMPTS - result.failedAttempts

        if (remaining > 0) {
          setError(`PIN salah. Sisa ${remaining} percobaan.`)
        } else {
          setLocked(true)
          setError(LOCKED_ERROR)
        }
      } else if (result.reason === 'locked') {
        setLocked(true)
        setError(LOCKED_ERROR)
      } else {
        setError('PIN belum diatur di perangkat ini. Muat ulang halaman.')
      }
    } catch {
      setError(SAVE_ERROR)
    } finally {
      setBusy(false)
    }
  }

  async function save(pin: string) {
    setBusy(true)

    try {
      await setPin(pin)
      onDone()
    } catch {
      setError(SAVE_ERROR)
      setBusy(false)
    }
  }

  function handleComplete(pin: string) {
    setError(null)

    if (step === 'current') {
      void checkCurrent(pin)
    } else if (step === 'new') {
      setFirstPin(pin)
      setStepIndex((index) => index + 1)
    } else if (pin === firstPin) {
      void save(pin)
    } else {
      setFirstPin('')
      setStepIndex(steps.indexOf('new'))
      setError('PIN tidak sama. Buat PIN dari awal.')
    }
  }

  return (
    <div className="flex flex-col items-center gap-4">
      <p className="text-sm text-slate-500">
        Langkah {stepIndex + 1} dari {steps.length}
      </p>
      <PinPad
        disabled={busy || locked}
        error={error}
        label={STEP_LABEL[mode][step]}
        onComplete={handleComplete}
      />
      {onCancel ? (
        <Button disabled={busy} variant="ghost" onClick={onCancel}>
          Batal
        </Button>
      ) : null}
    </div>
  )
}
