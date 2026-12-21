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
      className="flex flex-1 flex-col items-center justify-center gap-2 px-4 py-10 text-center"
    >
      {icon ? (
        <div aria-hidden="true" className="text-4xl text-slate-400">
          {icon}
        </div>
      ) : null}
      <Heading className="text-lg font-semibold text-slate-900" id={titleId}>
        {title}
      </Heading>
      {description ? (
        <p className="max-w-xs text-sm text-slate-600">{description}</p>
      ) : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </section>
  )
}
