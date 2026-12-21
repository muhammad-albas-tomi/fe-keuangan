/** Menggabungkan className, membuang nilai falsy. */
export function cx(...classes: Array<string | false | null | undefined>) {
  return classes.filter(Boolean).join(' ')
}

/** Cincin fokus keyboard yang seragam untuk semua kontrol. */
export const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700'
