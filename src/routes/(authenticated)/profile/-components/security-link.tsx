import { useNavigate } from '@tanstack/react-router'

import { cx, focusRing } from '#/components/ui/cx'

// Halaman Keamanan (/security) dikerjakan S1-FE-9. Rutenya belum ada di tipe
// router sampai tree digenerasi ulang (S1-FE-13), jadi navigasi memakai `href`
// (tetap SPA, tanpa tipe rute) alih-alih `<Link to>`. Ganti ke `<Link>` setelah
// rute terdaftar.
export function SecurityLink() {
  const navigate = useNavigate()

  return (
    <section
      aria-labelledby="profile-security"
      className="flex flex-col gap-2 border-t border-slate-200 pt-6"
    >
      <h2
        className="text-sm font-semibold text-slate-500"
        id="profile-security"
      >
        Keamanan
      </h2>
      <a
        className={cx(
          '-mx-4 flex min-h-14 items-center gap-3 px-4 py-2 hover:bg-slate-50',
          focusRing,
        )}
        href="/security"
        onClick={(event) => {
          if (
            event.button !== 0 ||
            event.metaKey ||
            event.ctrlKey ||
            event.shiftKey ||
            event.altKey
          ) {
            return
          }

          event.preventDefault()
          void navigate({ href: '/security' })
        }}
      >
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="font-medium text-slate-900">Kunci aplikasi</span>
          <span className="text-sm text-slate-500">
            PIN untuk membuka aplikasi
          </span>
        </span>
        <svg
          aria-hidden="true"
          className="size-5 shrink-0 text-slate-400"
          fill="none"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="1.75"
          viewBox="0 0 24 24"
        >
          <path d="m9 6 6 6-6 6" />
        </svg>
      </a>
    </section>
  )
}
