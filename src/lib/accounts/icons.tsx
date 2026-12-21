import type { ReactNode } from 'react'

import type { AccountType } from '#/types/api/account'

export type AccountIconDef = {
  /** Kunci yang disimpan di `AccountDto.icon` (`^[a-z0-9-]{1,32}$`). */
  key: string
  label: string
  /** Isi `<svg>` 24×24 bergaya garis. */
  glyph: ReactNode
}

// Set tetap (daftar ikon dikelola FE, §2.2). Menambah ikon cukup menambah
// baris di sini; jangan mengubah atau menghapus `key` yang sudah dipakai
// karena nilainya tersimpan di server.
export const ACCOUNT_ICONS: ReadonlyArray<AccountIconDef> = [
  {
    key: 'wallet',
    label: 'Dompet',
    glyph: (
      <>
        <path d="M4 7.5A2.5 2.5 0 0 1 6.5 5H18v3" />
        <path d="M4 7.5V17a2 2 0 0 0 2 2h12a1 1 0 0 0 1-1V9a1 1 0 0 0-1-1H6.5A2.5 2.5 0 0 1 4 7.5Z" />
        <circle cx="15.5" cy="13.5" r="1" />
      </>
    ),
  },
  {
    key: 'cash',
    label: 'Uang tunai',
    glyph: (
      <>
        <rect height="11" rx="2" width="18" x="3" y="6.5" />
        <circle cx="12" cy="12" r="2.5" />
        <path d="M6.5 10v4M17.5 10v4" />
      </>
    ),
  },
  {
    key: 'bank',
    label: 'Bank',
    glyph: (
      <>
        <path d="m3 9.5 9-5.5 9 5.5" />
        <path d="M6 10v8M10 10v8M14 10v8M18 10v8" />
        <path d="M3 20.5h18" />
      </>
    ),
  },
  {
    key: 'card',
    label: 'Kartu',
    glyph: (
      <>
        <rect height="13" rx="2" width="18" x="3" y="5.5" />
        <path d="M3 10h18M7 15h3" />
      </>
    ),
  },
  {
    key: 'ewallet',
    label: 'E-wallet',
    glyph: (
      <>
        <rect height="18" rx="2" width="10" x="7" y="3" />
        <path d="M11 18h2" />
      </>
    ),
  },
  {
    key: 'coins',
    label: 'Tabungan',
    glyph: (
      <>
        <ellipse cx="12" cy="7" rx="7" ry="3" />
        <path d="M5 7v5c0 1.66 3.13 3 7 3s7-1.34 7-3V7" />
        <path d="M5 12v5c0 1.66 3.13 3 7 3s7-1.34 7-3v-5" />
      </>
    ),
  },
  {
    key: 'safe',
    label: 'Brankas',
    glyph: (
      <>
        <rect height="15" rx="2" width="17" x="3.5" y="4.5" />
        <circle cx="12" cy="12" r="3" />
        <path d="M7 19.5V21M17 19.5V21" />
      </>
    ),
  },
  {
    key: 'briefcase',
    label: 'Usaha',
    glyph: (
      <>
        <rect height="12" rx="2" width="18" x="3" y="7.5" />
        <path d="M9 7.5V6a1.5 1.5 0 0 1 1.5-1.5h3A1.5 1.5 0 0 1 15 6v1.5M3 13h18" />
      </>
    ),
  },
  {
    key: 'home',
    label: 'Rumah',
    glyph: (
      <>
        <path d="m4 11 8-7 8 7" />
        <path d="M6 10v9h12v-9M10 19v-5h4v5" />
      </>
    ),
  },
  {
    key: 'chart',
    label: 'Investasi',
    glyph: (
      <>
        <path d="m4 17 5-5 4 4 7-8" />
        <path d="M15 8h5v5" />
      </>
    ),
  },
]

export const DEFAULT_ACCOUNT_ICON = 'wallet'

/** Ikon awal form baru, mengikuti tipe sampai pengguna memilih sendiri. */
export const DEFAULT_ICON_BY_TYPE: Record<AccountType, string> = {
  cash: 'cash',
  bank: 'bank',
  ewallet: 'ewallet',
}

const ICON_BY_KEY = new Map(ACCOUNT_ICONS.map((icon) => [icon.key, icon]))

export function isKnownAccountIcon(key: string) {
  return ICON_BY_KEY.has(key)
}

/**
 * Ikon dekoratif (`aria-hidden`). Kunci yang tidak dikenal (mis. dari versi
 * aplikasi lain) jatuh ke ikon dompet agar baris tetap tampil.
 */
export function AccountIcon({
  name,
  className = 'size-6',
}: {
  name: string
  className?: string
}) {
  const icon = ICON_BY_KEY.get(name) ?? ICON_BY_KEY.get(DEFAULT_ACCOUNT_ICON)

  return (
    <svg
      aria-hidden="true"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.75"
      viewBox="0 0 24 24"
    >
      {icon?.glyph}
    </svg>
  )
}
