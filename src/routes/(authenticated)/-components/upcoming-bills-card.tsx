import { Link } from '@tanstack/react-router'
import { useMemo } from 'react'

import { cardClass, cx, focusRing } from '#/components/ui/cx'
import { useOnlineStatus } from '#/hooks/use-online-status'
import { useUpcomingRecurring } from '#/lib/recurring/queries'
import type { RecurringUpcomingDto } from '#/types/api/recurring'
import { formatRupiah } from '#/utils/rupiah'

const MAX_ITEMS = 3

function dueLabel(daysUntil: number) {
  if (daysUntil === 0) return 'hari ini'
  if (daysUntil === 1) return 'besok'

  return `${daysUntil} hari lagi`
}

/**
 * Butir pengingat (F08-3): hanya `remind` (tagihan tetap, ≤ 2 hari lagi; BE
 * yang menentukan), urut jatuh tempo lalu nama, paling banyak 3.
 */
function selectReminders(
  upcoming: readonly RecurringUpcomingDto[],
): RecurringUpcomingDto[] {
  return upcoming
    .filter((item) => item.remind)
    .sort(
      (a, b) =>
        a.dueOn.localeCompare(b.dueOn) || a.name.localeCompare(b.name, 'id'),
    )
    .slice(0, MAX_ITEMS)
}

/**
 * Pengingat tagihan tetap di Beranda (F08-3, K-S3-6a: dalam aplikasi). Hanya
 * online dan tanpa galat: pengingat bukan informasi kritis, jadi Beranda tidak
 * menampilkan galat atau data lama untuknya.
 */
export function UpcomingBillsCard() {
  const online = useOnlineStatus()
  const query = useUpcomingRecurring({ days: 7 })
  const reminders = useMemo(
    () => (query.data ? selectReminders(query.data) : []),
    [query.data],
  )

  if (!online || query.isError || reminders.length === 0) return null

  return (
    <section
      aria-label="Pengingat tagihan"
      className={cx(cardClass, 'flex flex-col gap-3 p-6')}
    >
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-base font-medium text-ink">
          Tagihan segera jatuh tempo
        </h2>
        <Link
          className={cx(
            '-my-2 -mr-2 inline-flex min-h-11 shrink-0 items-center rounded-full px-2 text-sm font-medium text-brand underline-offset-4 hover:underline',
            focusRing,
          )}
          to="/recurring"
        >
          Kelola
        </Link>
      </div>
      <ul className="flex flex-col gap-2">
        {reminders.map((item) => (
          <li
            className="text-sm text-ink [overflow-wrap:anywhere]"
            key={item.ruleId}
          >
            {item.name} ·{' '}
            <span className="tabular-nums">{formatRupiah(item.amount)}</span> ·{' '}
            {dueLabel(item.daysUntil)}
          </li>
        ))}
      </ul>
    </section>
  )
}
