import { createFileRoute } from '@tanstack/react-router'

import { pageTitleClass } from '#/components/ui/cx'

export const Route = createFileRoute('/(authenticated)/')({
  component: Home,
})

// Empty state sampai anggaran bulanan (F02) tersedia di Sprint 2.
function Home() {
  return (
    <section className="flex flex-1 flex-col items-center justify-center gap-2 text-center">
      <h1 className={pageTitleClass}>Beranda</h1>
      <p className="text-ink-muted">
        Batas harian tampil setelah anggaran bulanan diisi.
      </p>
    </section>
  )
}
