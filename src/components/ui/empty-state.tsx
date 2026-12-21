import { useId } from 'react'
import type { ReactNode } from 'react'

export interface EmptyStateProps {
  title: ReactNode
  description?: ReactNode
  /** Ikon/ilustrasi dekoratif; disembunyikan dari pembaca layar. */
  icon?: ReactNode
  /** Aksi utama, mis. `<Button>Tambah akun</Button>`. */
  action?: ReactNode
  /** Level heading judul agar urutan heading halaman tetap benar. */
  headingLevel?: 2 | 3
}

export function EmptyState({
  title,
  description,
  icon,
  action,
  headingLevel = 2,
}: EmptyStateProps) {
  const titleId = useId()
  const Heading = headingLevel === 2 ? 'h2' : 'h3'

  return (
    <section
      aria-labelledby={titleId}
      className="flex flex-1 flex-col items-center justify-center gap-2 px-6 py-12 text-center"
    >
      {icon ? (
        <div aria-hidden="true" className="text-4xl text-ink-muted">
          {icon}
        </div>
      ) : null}
      <Heading
        className="text-xl font-normal tracking-tight text-ink"
        id={titleId}
      >
        {title}
      </Heading>
      {description ? (
        <p className="max-w-xs text-sm text-ink-muted">{description}</p>
      ) : null}
      {action ? <div className="mt-3">{action}</div> : null}
    </section>
  )
}
