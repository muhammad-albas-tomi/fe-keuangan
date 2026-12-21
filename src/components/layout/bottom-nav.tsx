import { Link } from '@tanstack/react-router'

import { NavIcon } from './nav-icons'
import type { NavItem } from './nav-items'

export function BottomNav({ items }: { items: ReadonlyArray<NavItem> }) {
  if (items.length < 2) return null

  return (
    <nav aria-label="Navigasi utama" className="border-t border-line">
      <ul className="flex">
        {items.map((item) => (
          <li className="flex-1" key={item.label}>
            <Link
              activeOptions={{ exact: item.to === '/' }}
              activeProps={{ className: 'font-semibold text-brand' }}
              className="group flex min-h-16 flex-col items-center justify-center gap-1 py-2 text-xs text-ink-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand"
              to={item.to}
            >
              {item.icon ? (
                <span className="flex h-8 w-14 items-center justify-center rounded-full transition-colors group-aria-[current=page]:bg-accent">
                  <NavIcon name={item.icon} />
                </span>
              ) : null}
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}
