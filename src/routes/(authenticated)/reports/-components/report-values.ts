import {
  formatLocalDate,
  shiftLocalDate,
} from '#/components/transactions/transaction-values'
import type { ReportPeriodDto } from '#/types/api/report'
import type { LocalDate } from '#/types/api/transaction'

type PeriodRange = Pick<ReportPeriodDto, 'periodStart' | 'periodEnd'>

const monthFormatter = new Intl.DateTimeFormat('id-ID', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
})
const dayMonthFormatter = new Intl.DateTimeFormat('id-ID', {
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
})

function toUtc(date: LocalDate) {
  return new Date(`${date}T00:00:00Z`)
}

/**
 * Label periode yang mudah dibaca. Periode satu bulan kalender penuh →
 * `"Desember 2026"`; periode yang mulai di tengah bulan (tanggal gajian) →
 * `"25 Nov – 24 Des 2026"`, atau dengan dua tahun bila melintasi tahun.
 */
export function formatPeriodLabel({ periodStart, periodEnd }: PeriodRange) {
  const fullMonth =
    periodStart.endsWith('-01') &&
    periodStart.slice(0, 7) === periodEnd.slice(0, 7) &&
    shiftLocalDate(periodEnd, 1).endsWith('-01')

  if (fullMonth) return monthFormatter.format(toUtc(periodStart))

  if (periodStart.slice(0, 4) !== periodEnd.slice(0, 4)) {
    return `${formatLocalDate(periodStart)} – ${formatLocalDate(periodEnd)}`
  }

  return `${dayMonthFormatter.format(toUtc(periodStart))} – ${formatLocalDate(periodEnd)}`
}

/** Opsi pemilih periode: periode berjalan diberi tanda kata, bukan warna. */
export function periodOptionLabel(period: ReportPeriodDto) {
  const label = formatPeriodLabel(period)

  return period.isComplete ? label : `${label} · Berjalan`
}

/**
 * Bagian (persen bulat) `amount` dari `total` untuk teks pendamping batang.
 * Nilai positif yang terlalu kecil untuk dibulatkan ke 1% ditulis `"<1%"`.
 */
export function formatShare(amount: number, total: number) {
  if (total <= 0 || amount <= 0) return '0%'

  const percent = Math.round((amount * 100) / total)

  return percent === 0 ? '<1%' : `${percent}%`
}
