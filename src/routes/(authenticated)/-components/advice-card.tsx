import { useId } from 'react'

import { Button } from '#/components/ui'
import { cardClass, cx } from '#/components/ui/cx'
import { useOnlineStatus } from '#/hooks/use-online-status'
import { getAdviceErrorMessage } from '#/lib/advice/errors'
import { useAdvice, useAdviceFeedback } from '#/lib/advice/queries'
import type { AdviceDto, AdviceFeedback } from '#/types/api/advice'
import type { LocalDate } from '#/types/api/transaction'

const FEEDBACK_OPTIONS: ReadonlyArray<{
  value: AdviceFeedback
  label: string
}> = [
  { value: 'helpful', label: 'Berguna' },
  { value: 'not_helpful', label: 'Tidak berguna' },
]

/**
 * Saran hari ini (F09) dari `GET /advice`, paling banyak dua. Saran bukan
 * informasi kritis: tanpa saran, offline tanpa data, atau gagal dimuat, kartu
 * tidak tampil (tanpa kerangka dan tanpa pesan galat) supaya bagian lain
 * Beranda tidak terganggu.
 */
export function AdviceCard({ today }: { today: LocalDate }) {
  const online = useOnlineStatus()
  const query = useAdvice({ today, enabled: online })
  const advice = query.data
  const titleId = useId()

  if (!advice || advice.length === 0) return null

  return (
    <section
      aria-labelledby={titleId}
      className={cx(cardClass, 'flex flex-col gap-4 p-6')}
    >
      <h2 className="text-base font-medium text-ink" id={titleId}>
        Saran untukmu
      </h2>
      <ul className="flex flex-col gap-4">
        {advice.map((item) => (
          <AdviceItem advice={item} key={item.id} />
        ))}
      </ul>
    </section>
  )
}

/**
 * Satu saran dengan umpan balik. `aria-pressed` mengikuti pilihan yang sudah
 * tersimpan di server (tanpa pembaruan optimis): selama mengirim kedua tombol
 * terkunci, dan bila gagal pilihan lama tetap tampil bersama pesannya.
 */
function AdviceItem({ advice }: { advice: AdviceDto }) {
  const messageId = useId()
  const feedback = useAdviceFeedback()
  const sending = feedback.isPending ? feedback.variables.feedback : null

  function choose(value: AdviceFeedback) {
    if (value === advice.feedback) return

    feedback.mutate({ id: advice.id, feedback: value })
  }

  return (
    <li className="flex flex-col gap-3 border-b border-line pb-4 last:border-b-0 last:pb-0">
      <p className="text-base text-ink [overflow-wrap:anywhere]" id={messageId}>
        {advice.message}
      </p>
      <div
        aria-label="Apakah saran ini berguna?"
        className="flex flex-wrap gap-2"
        role="group"
      >
        {FEEDBACK_OPTIONS.map(({ value, label }) => {
          const selected = advice.feedback === value

          return (
            <Button
              aria-describedby={messageId}
              aria-pressed={selected}
              disabled={sending !== null}
              key={value}
              loading={sending === value}
              variant={selected ? 'secondary' : 'outline'}
              onClick={() => choose(value)}
            >
              {selected ? <CheckIcon /> : null}
              {label}
            </Button>
          )
        })}
      </div>
      {feedback.isError ? (
        <p className="text-sm text-danger" role="alert">
          {getAdviceErrorMessage(feedback.error)} Pilihanmu belum tersimpan.
        </p>
      ) : null}
      {feedback.isSuccess ? (
        <p className="text-sm text-ink-muted" role="status">
          Terima kasih, pilihanmu tersimpan.
        </p>
      ) : null}
    </li>
  )
}

function CheckIcon() {
  return (
    <svg
      aria-hidden="true"
      className="size-4"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="2.5"
      viewBox="0 0 24 24"
    >
      <path d="m5 12 5 5 9-10" />
    </svg>
  )
}
