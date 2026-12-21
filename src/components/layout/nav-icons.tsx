export type NavIconName = 'home' | 'accounts' | 'categories' | 'profile'

const PATHS: Record<NavIconName, string> = {
  home: 'M4 11.5 12 5l8 6.5V19a1 1 0 0 1-1 1h-4v-5.5h-6V20H5a1 1 0 0 1-1-1v-7.5Z',
  accounts:
    'M4 7.5A1.5 1.5 0 0 1 5.5 6H18a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7.5Zm0 0A1.5 1.5 0 0 0 5.5 9H20m-4 5h.01',
  categories:
    'M4 5.5A1.5 1.5 0 0 1 5.5 4h5.4a1.5 1.5 0 0 1 1.06.44l7.1 7.1a1.5 1.5 0 0 1 0 2.12l-5.4 5.4a1.5 1.5 0 0 1-2.12 0l-7.1-7.1A1.5 1.5 0 0 1 4 10.9V5.5Zm4.5 2.5h.01',
  profile: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 8a7 7 0 0 1 14 0',
}

/** Ikon garis 24×24 untuk navigasi bawah; mengikuti `currentColor`. */
export function NavIcon({ name }: { name: NavIconName }) {
  return (
    <svg
      aria-hidden="true"
      className="size-6"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.75"
      viewBox="0 0 24 24"
    >
      <path d={PATHS[name]} />
    </svg>
  )
}
