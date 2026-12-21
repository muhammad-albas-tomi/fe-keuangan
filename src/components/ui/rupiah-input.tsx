import { useImperativeHandle, useLayoutEffect, useRef } from 'react'
import type { ChangeEvent, ComponentProps } from 'react'

import { formatThousands, parseRupiahInput } from '#/utils/rupiah'
import type { RupiahParseResult } from '#/utils/rupiah'

import { cx } from './cx'
import { FieldShell, controlClass } from './field'
import type { FieldProps } from './field'

export type RupiahRejectReason = Extract<
  RupiahParseResult,
  { ok: false }
>['reason']

export interface RupiahInputProps
  extends
    FieldProps,
    Omit<
      ComponentProps<'input'>,
      'children' | 'value' | 'defaultValue' | 'onChange' | 'type' | 'inputMode'
    > {
  /** Integer rupiah, atau `null` bila isian kosong. */
  value: number | null
  onValueChange: (value: number | null) => void
  /** Dipanggil saat ketikan ditolak: bukan integer, atau > MAX_SAFE_INTEGER. */
  onReject?: (reason: RupiahRejectReason) => void
}

const DIGIT = /\d/

function countDigits(text: string) {
  let count = 0

  for (const char of text) if (DIGIT.test(char)) count++

  return count
}

/** Posisi kursor di `formatted` setelah `digits` angka pertama. */
function caretAfterDigits(formatted: string, digits: number) {
  let seen = 0

  for (let index = 0; index < formatted.length; index++) {
    if (seen === digits) return index
    if (DIGIT.test(formatted.charAt(index))) seen++
  }

  return formatted.length
}

export function RupiahInput({
  id,
  label,
  hint,
  error,
  value,
  onValueChange,
  onReject,
  className,
  ref,
  'aria-describedby': describedBy,
  ...props
}: RupiahInputProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  // Jumlah digit di kiri kursor saat mengetik; dipakai untuk menaruh ulang
  // kursor setelah titik ribuan disisipkan/dibuang.
  const pendingCaret = useRef<number | null>(null)
  const display = value === null ? '' : formatThousands(value)

  useImperativeHandle(ref, () => inputRef.current as HTMLInputElement, [])

  useLayoutEffect(() => {
    const input = inputRef.current
    const digits = pendingCaret.current

    pendingCaret.current = null

    if (!input || digits === null || document.activeElement !== input) return

    const position = caretAfterDigits(display, digits)

    input.setSelectionRange(position, position)
  }, [display])

  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    const input = event.target
    const raw = input.value
    const caret = input.selectionStart ?? raw.length
    const result = parseRupiahInput(raw)

    if (!result.ok) {
      // Nilai tidak diubah: React mengembalikan isian ke `display` setelah
      // handler ini selesai, lalu kursor dikembalikan ke posisi sebelum ketikan.
      const previousCaret = Math.max(0, caret - (raw.length - display.length))

      queueMicrotask(() =>
        input.setSelectionRange(previousCaret, previousCaret),
      )
      onReject?.(result.reason)

      return
    }

    pendingCaret.current = countDigits(raw.slice(0, caret))
    onValueChange(result.value)
  }

  return (
    <FieldShell
      describedBy={describedBy}
      error={error}
      hint={hint}
      id={id}
      label={label}
    >
      {(control) => (
        <div className="relative">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-4 flex items-center text-base text-ink-muted"
          >
            Rp
          </span>
          <input
            autoComplete="off"
            {...props}
            {...control}
            className={controlClass(
              control['aria-invalid'] === true,
              cx('pl-11 tabular-nums', className),
            )}
            inputMode="numeric"
            ref={inputRef}
            type="text"
            value={display}
            onChange={handleChange}
          />
        </div>
      )}
    </FieldShell>
  )
}
