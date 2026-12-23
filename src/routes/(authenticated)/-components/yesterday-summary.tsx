import { shiftLocalDate } from '#/components/transactions/transaction-values'
import { cardClass, cx } from '#/components/ui/cx'
import { useOnlineStatus } from '#/hooks/use-online-status'
import { useServerDailyLimit } from '#/lib/daily-limit/server'
import { usePushActive } from '#/lib/pwa/push-status'
import type { LocalDate } from '#/types/api/transaction'
import { formatRupiah } from '#/utils/rupiah'

/**
 * Ringkasan kemarin (F10) sebagai pengganti notifikasi ringkasan harian: hanya
 * bila push tidak aktif di perangkat ini (`undefined` = belum diketahui, belum
 * tampil) dan online. Angka dari snapshot `GET /daily-limit?date=kemarin`;
 * snapshot tidak ada (404) atau gagal dimuat -> tidak tampil.
 */
export function YesterdaySummary({ today }: { today: LocalDate }) {
  const online = useOnlineStatus()
  const pushActive = usePushActive()
  const yesterday = shiftLocalDate(today, -1)
  const enabled = pushActive === false && online
  const query = useServerDailyLimit({ enabled, date: yesterday })
  const dto =
    enabled && query.data?.dailyLimit.date === yesterday
      ? query.data.dailyLimit
      : undefined

  if (!dto) return null

  const over = dto.remainingToday < 0

  return (
    <section
      aria-label="Ringkasan kemarin"
      className={cx(cardClass, 'flex flex-col gap-1 p-6')}
    >
      <h2 className="text-base font-medium text-ink">Kemarin</h2>
      <p className="text-sm text-ink-muted" data-testid="yesterday-summary">
        Terpakai{' '}
        <span className="text-ink tabular-nums">
          {formatRupiah(dto.spentToday)}
        </span>{' '}
        dari batas{' '}
        <span className="text-ink tabular-nums">{formatRupiah(dto.limit)}</span>
        , {over ? 'lewat' : 'sisa'}{' '}
        <span
          className={cx(
            'font-medium tabular-nums',
            over ? 'text-danger' : 'text-ink',
          )}
        >
          {formatRupiah(Math.abs(dto.remainingToday))}
        </span>
        .
      </p>
    </section>
  )
}
