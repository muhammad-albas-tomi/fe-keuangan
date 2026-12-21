/** Menggabungkan className, membuang nilai falsy. */
export function cx(...classes: Array<string | false | null | undefined>) {
  return classes.filter(Boolean).join(' ')
}

/** Cincin fokus keyboard yang seragam untuk semua kontrol. */
export const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand'

/** Kartu putih lembut di atas latar krem-hijau. */
export const cardClass = 'rounded-card bg-surface shadow-card'

/** Judul layar (`<h1>`) halaman terproteksi. */
export const pageTitleClass = 'text-2xl font-normal tracking-tight text-ink'

/** Kotak informasi/peringatan nonkritis (offline, mode baca-saja). */
export const noticeClass =
  'rounded-control bg-warn-soft px-4 py-3 text-sm text-warn-ink'
