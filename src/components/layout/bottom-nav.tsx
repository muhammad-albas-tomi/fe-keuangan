import { Link } from '@tanstack/react-router'

import type { NavItem } from './nav-items'

export function BottomNav({ items }: { items: ReadonlyArray<NavItem> }) {
  if (items.length < 2) return null

  return (
    <nav aria-label="Navigasi utama" className="border-t border-slate-200">
      <ul className="flex">
        {items.map((item) => (
          <li className="flex-1" key={item.label}>
            <Link
              activeOptions={{ exact: item.to === '/' }}
              activeProps={{ className: 'font-semibold text-slate-900' }}
              className="flex min-h-14 items-center justify-center text-sm text-slate-500"
              to={item.to}
            >
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}
