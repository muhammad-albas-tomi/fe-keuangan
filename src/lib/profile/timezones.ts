import type { SelectOption } from '#/components/ui'
import type { LocalDate } from '#/types/api/transaction'

// Zona waktu Indonesia di atas daftar (F01-4).
const INDONESIA_ZONES: ReadonlyArray<SelectOption> = [
  { value: 'Asia/Jakarta', label: 'Asia/Jakarta (WIB)' },
  { value: 'Asia/Makassar', label: 'Asia/Makassar (WITA)' },
  { value: 'Asia/Jayapura', label: 'Asia/Jayapura (WIT)' },
]

function supportedTimeZones(): Array<string> {
  // Safari < 15.4 belum punya `supportedValuesOf`: cukup tiga zona Indonesia.
  return typeof Intl.supportedValuesOf === 'function'
    ? Intl.supportedValuesOf('timeZone')
    : []
}

/** Label tampilan zona: `Asia/Makassar (WITA)`, `America/New York`. */
export function timeZoneLabel(zone: string): string {
  return (
    INDONESIA_ZONES.find((option) => option.value === zone)?.label ??
    zone.replaceAll('_', ' ')
  )
}

/**
 * Opsi zona waktu: Indonesia dulu, lalu seluruh daftar IANA peramban.
 * Semua zona di `current` (efektif dan tertunda) selalu ada di daftar walau
 * peramban tidak mengenalnya.
 */
export function getTimeZoneOptions(
  ...current: Array<string>
): Array<SelectOption> {
  const indonesia = new Set(INDONESIA_ZONES.map((zone) => zone.value))
  const others = new Set(
    supportedTimeZones().filter((zone) => !indonesia.has(zone)),
  )

  for (const zone of current) {
    if (!indonesia.has(zone)) others.add(zone)
  }

  return [
    ...INDONESIA_ZONES,
    ...Array.from(others)
      .sort()
      .map((zone) => ({ value: zone, label: timeZoneLabel(zone) })),
  ]
}

const longDateFormatter = new Intl.DateTimeFormat('id-ID', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
})

/** `2026-12-23` → `Rabu, 23 Desember 2026` (tanggal lokal, tanpa geser zona). */
export function formatLongDate(date: LocalDate): string {
  return longDateFormatter.format(new Date(`${date}T00:00:00Z`))
}
