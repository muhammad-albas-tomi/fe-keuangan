import { Link } from '@tanstack/react-router'

import { cardClass, cx, focusRing } from '#/components/ui/cx'

export function SecurityLink() {
  return (
    <section
      aria-labelledby="profile-security"
      className="flex flex-col gap-3 border-t border-line pt-6"
    >
      <h2 className="text-sm font-medium text-ink-muted" id="profile-security">
        Keamanan
      </h2>
      <Link
        className={cx(
          cardClass,
          'flex min-h-16 items-center gap-3 px-5 py-3 hover:bg-canvas',
          focusRing,
        )}
        to="/security"
      >
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-base font-medium text-ink">Kunci aplikasi</span>
          <span className="text-sm text-ink-muted">
            PIN untuk membuka aplikasi
          </span>
        </span>
        <svg
          aria-hidden="true"
          className="size-5 shrink-0 text-ink-muted"
          fill="none"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="1.75"
          viewBox="0 0 24 24"
        >
          <path d="m9 6 6 6-6 6" />
        </svg>
      </Link>
    </section>
  )
}
