import type { LinkProps } from '@tanstack/react-router'

export type NavItem = {
  to: LinkProps['to']
  label: string
}

// Navigasi bawah AppShell. Item fitur lain ditambahkan S1-FE-13; nav baru
// tampil setelah ada minimal dua item.
export const NAV_ITEMS: ReadonlyArray<NavItem> = [{ to: '/', label: 'Beranda' }]
