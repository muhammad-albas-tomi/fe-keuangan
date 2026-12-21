import type { LinkProps } from '@tanstack/react-router'

import type { NavIconName } from './nav-icons'

export type NavItem = {
  to: LinkProps['to']
  label: string
  /** Ikon garis di atas label; tanpa ini hanya label yang tampil. */
  icon?: NavIconName
}

// Navigasi bawah AppShell. Item fitur lain ditambahkan S1-FE-13; nav baru
// tampil setelah ada minimal dua item.
export const NAV_ITEMS: ReadonlyArray<NavItem> = [
  { to: '/', label: 'Beranda', icon: 'home' },
]
