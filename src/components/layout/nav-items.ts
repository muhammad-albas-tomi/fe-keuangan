import type { LinkProps } from '@tanstack/react-router'

import type { NavIconName } from './nav-icons'

export type NavItem = {
  to: LinkProps['to']
  label: string
  /** Ikon garis di atas label; tanpa ini hanya label yang tampil. */
  icon?: NavIconName
}

// Navigasi bawah AppShell (K-12); tampil setelah ada minimal dua item. Akun,
// Kategori, dan Transaksi berulang (T8 Sprint 3) dibuka dari Profil.
export const NAV_ITEMS: ReadonlyArray<NavItem> = [
  { to: '/', label: 'Beranda', icon: 'home' },
  { to: '/transactions', label: 'Riwayat', icon: 'history' },
  { to: '/budget', label: 'Anggaran', icon: 'budget' },
  { to: '/goals', label: 'Target', icon: 'goals' },
  { to: '/profile', label: 'Profil', icon: 'profile' },
]
