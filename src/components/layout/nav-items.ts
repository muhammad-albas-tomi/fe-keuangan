import type { LinkProps } from '@tanstack/react-router'

import type { NavIconName } from './nav-icons'

export type NavItem = {
  to: LinkProps['to']
  label: string
  /** Ikon garis di atas label; tanpa ini hanya label yang tampil. */
  icon?: NavIconName
}

// Navigasi bawah AppShell; tampil setelah ada minimal dua item. Keamanan
// diakses dari Profil.
export const NAV_ITEMS: ReadonlyArray<NavItem> = [
  { to: '/', label: 'Beranda', icon: 'home' },
  { to: '/accounts', label: 'Akun', icon: 'accounts' },
  { to: '/categories', label: 'Kategori', icon: 'categories' },
  { to: '/profile', label: 'Profil', icon: 'profile' },
]
