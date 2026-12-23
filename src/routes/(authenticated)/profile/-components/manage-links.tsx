import { Link } from '@tanstack/react-router'
import type { LinkProps } from '@tanstack/react-router'

import { cardClass, cx } from '#/components/ui/cx'

const LINKS: ReadonlyArray<{
  to: LinkProps['to']
  title: string
  subtitle: string
}> = [
  {
    to: '/accounts',
    title: 'Akun keuangan',
    subtitle: 'Dompet, bank, dan saldo',
  },
  { to: '/categories', title: 'Kategori', subtitle: 'Kelompok pengeluaran' },
  {
    to: '/recurring',
    title: 'Transaksi berulang',
    subtitle: 'Tagihan dan pemasukan rutin',
  },
  { to: '/reports', title: 'Laporan', subtitle: 'Ringkasan bulanan dan CSV' },
  {
    to: '/profile/notifications',
    title: 'Notifikasi',
    subtitle: 'Peringatan batas dan pengingat',
  },
]

/** Pintu ke layar yang tidak punya slot di navigasi bawah (K-12). */
export function ManageLinks() {
  return (
    <nav aria-label="Kelola data">
      <ul className={cx(cardClass, 'overflow-hidden')}>
        {LINKS.map((link) => (
          <li className="border-b border-line last:border-b-0" key={link.title}>
            <Link
              className="flex min-h-16 w-full items-center gap-3 px-5 py-3 hover:bg-canvas focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand"
              to={link.to}
            >
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-base font-medium text-ink">
                  {link.title}
                </span>
                <span className="truncate text-sm text-ink-muted">
                  {link.subtitle}
                </span>
              </span>
              <svg
                aria-hidden="true"
                className="size-5 shrink-0 text-ink-muted"
                fill="none"
                stroke="currentColor"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                viewBox="0 0 24 24"
              >
                <path d="m9 6 6 6-6 6" />
              </svg>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}
