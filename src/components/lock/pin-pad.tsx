import { useEffect, useId, useRef, useState } from 'react'
import type { ReactNode } from 'react'

import { cx, focusRing } from '#/components/ui/cx'
import { PIN_LENGTH } from '#/lib/lock/pin'

export interface PinPadProps {
  /** Judul langkah, mis. "Masukkan PIN". Juga menjadi nama grup aksesibel. */
  label: ReactNode
  /** Dipanggil sekali saat digit ke-6 terisi. */
  onComplete: (pin: string) => void
  /** Pesan kesalahan; tampil selama belum ada digit baru diketik. */
  error?: ReactNode
  /**
   * Menonaktifkan input, mis. selama PIN diperiksa. Digit tetap tampil sampai
   * `disabled` kembali `false` atau `error` terisi, lalu pad dikosongkan untuk
   * percobaan berikut. Kosongkan `error` saat mulai memeriksa.
   */
  disabled?: boolean
}

const DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as const

const KEY_BASE_CLASS = cx(
  'mx-auto flex size-16 touch-manipulation items-center justify-center rounded-full text-3xl font-light text-ink tabular-nums transition-colors select-none disabled:cursor-not-allowed disabled:opacity-50',
  focusRing,
)
const DIGIT_KEY_CLASS = cx(
  KEY_BASE_CLASS,
  'bg-surface shadow-card hover:bg-accent-soft active:bg-accent',
)
const ACTION_KEY_CLASS = cx(
  KEY_BASE_CLASS,
  'hover:bg-surface-muted active:bg-accent',
)

function isEditable(target: EventTarget | null) {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement ||
      target instanceof HTMLSelectElement)
  )
}

/**
 * Papan PIN 6 digit: indikator titik, grid tombol 3×4, dan keyboard fisik
 * (0-9 dan Backspace, termasuk numpad). Pad mengelola digitnya sendiri;
 * pemanggil cukup menerima `onComplete`.
 */
export function PinPad({
  label,
  onComplete,
  error,
  disabled = false,
}: PinPadProps) {
  const labelId = useId()
  const errorId = useId()
  const [digits, setDigits] = useState('')
  const hasError = error !== undefined && error !== null && error !== false
  // Pesan kesalahan milik percobaan sebelumnya; hilang saat mengetik lagi.
  const showError = hasError && digits.length === 0

  // PIN lengkap sudah diserahkan lewat `onComplete`. Setelah pemanggil selesai
  // (tidak lagi `disabled`) atau melaporkan error, kosongkan pad agar
  // percobaan berikutnya mulai dari awal.
  if (digits.length === PIN_LENGTH && (!disabled || hasError)) setDigits('')

  function addDigit(digit: string) {
    if (disabled || digits.length >= PIN_LENGTH) return

    const next = digits + digit

    setDigits(next)

    if (next.length === PIN_LENGTH) onComplete(next)
  }

  function removeDigit() {
    if (disabled || digits.length === PIN_LENGTH) return

    setDigits(digits.slice(0, -1))
  }

  // Pendengar dipasang sekali; ia memanggil handler terbaru lewat ref agar
  // tidak dilepas-pasang di setiap render.
  const keyActions = useRef({ addDigit, removeDigit })

  useEffect(() => {
    keyActions.current = { addDigit, removeDigit }
  })

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        isEditable(event.target)
      ) {
        return
      }

      if (/^[0-9]$/.test(event.key)) {
        event.preventDefault()
        keyActions.current.addDigit(event.key)
      } else if (event.key === 'Backspace') {
        event.preventDefault()
        keyActions.current.removeDigit()
      }
    }

    document.addEventListener('keydown', handleKeyDown)

    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [])

  return (
    <div
      aria-busy={disabled || undefined}
      aria-describedby={showError ? errorId : undefined}
      aria-labelledby={labelId}
      className="mx-auto flex w-full max-w-xs flex-col items-center gap-5"
      role="group"
    >
      <p
        className="text-center text-xl font-normal tracking-tight text-ink"
        id={labelId}
      >
        {label}
      </p>

      <div
        aria-label={`${digits.length} dari ${PIN_LENGTH} digit terisi`}
        className="flex h-4 items-center gap-4"
        role="img"
      >
        {Array.from({ length: PIN_LENGTH }, (_, index) => (
          <span
            aria-hidden="true"
            className={cx(
              'size-3.5 rounded-full border-2 transition-colors',
              index < digits.length
                ? 'border-brand bg-brand'
                : showError
                  ? 'border-danger'
                  : 'border-line-strong',
            )}
            key={index}
          />
        ))}
      </div>

      <div className="min-h-10 text-center">
        {showError ? (
          <p className="text-sm text-danger" id={errorId} role="alert">
            {error}
          </p>
        ) : null}
      </div>

      <div className="grid w-full grid-cols-3 gap-y-3">
        {DIGITS.map((digit) => (
          <button
            className={DIGIT_KEY_CLASS}
            disabled={disabled}
            key={digit}
            type="button"
            onClick={() => addDigit(digit)}
          >
            {digit}
          </button>
        ))}
        <span aria-hidden="true" />
        <button
          className={DIGIT_KEY_CLASS}
          disabled={disabled}
          type="button"
          onClick={() => addDigit('0')}
        >
          0
        </button>
        <button
          aria-label="Hapus digit terakhir"
          className={ACTION_KEY_CLASS}
          disabled={disabled}
          type="button"
          onClick={removeDigit}
        >
          <svg
            aria-hidden="true"
            className="size-6"
            fill="none"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="1.75"
            viewBox="0 0 24 24"
          >
            <path d="M9 5h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-6-7 6-7Z" />
            <path d="m12.5 10 4 4m0-4-4 4" />
          </svg>
        </button>
      </div>
    </div>
  )
}
