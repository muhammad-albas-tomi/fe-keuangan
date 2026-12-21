import type { SelectOption } from '#/components/ui'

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

/**
 * Opsi zona waktu: Indonesia dulu, lalu seluruh daftar IANA peramban.
 * `current` selalu ada di daftar walau peramban tidak mengenalnya.
 */
export function getTimeZoneOptions(current: string): Array<SelectOption> {
  const indonesia = new Set(INDONESIA_ZONES.map((zone) => zone.value))
  const others = new Set(
    supportedTimeZones().filter((zone) => !indonesia.has(zone)),
  )

  if (!indonesia.has(current)) others.add(current)

  return [
    ...INDONESIA_ZONES,
    ...Array.from(others)
      .sort()
      .map((zone) => ({ value: zone, label: zone.replaceAll('_', ' ') })),
  ]
}
