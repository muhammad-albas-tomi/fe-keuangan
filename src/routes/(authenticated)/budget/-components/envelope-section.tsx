import { Button, ListGroup, ListItem, StatusBadge } from '#/components/ui'
import { cardClass, cx, noticeClass } from '#/components/ui/cx'
import type { EnvelopeUsage } from '#/lib/budgets/envelope'
import { formatRupiah } from '#/utils/rupiah'

import type { EnvelopeRow } from './envelopes'

export interface EnvelopeSectionProps {
  rows: ReadonlyArray<EnvelopeRow>
  /** F; `null` bila pemasukan belum diisi (jatah belum bisa diatur). */
  fund: number | null
  /** Σ jatah. */
  total: number
  /** Σ jatah > max(F, 0): peringatan, tidak memblokir (D-11). */
  overAllocated: boolean
  /** Periode proyeksi: yang tampil jatah default kategori, bukan data server. */
  projected: boolean
  /** Kategori belum terbaca: baris belum bisa ditampilkan. */
  categories: 'loading' | 'failed' | 'ready'
  /** Terpakai per `categoryId`; amplop tanpa entri tidak menampilkan pemakaian. */
  usage: ReadonlyMap<string, EnvelopeUsage>
  readOnly: boolean
  onSelect: (row: EnvelopeRow) => void
  onMove: () => void
}

const HEADING_ID = 'budget-envelopes'

const nameList = new Intl.ListFormat('id-ID', { type: 'conjunction' })

/** Bagian "Amplop": jatah per kategori fleksibel dibanding dana fleksibel (F06-3, F06-5). */
export function EnvelopeSection({
  rows,
  fund,
  total,
  overAllocated,
  projected,
  categories,
  usage,
  readOnly,
  onSelect,
  onMove,
}: EnvelopeSectionProps) {
  const exhausted = rows.filter((row) => usage.get(row.categoryId)?.exhausted)
  const editable = !readOnly && fund !== null
  const sources = rows.filter((row) => row.flexible && (row.amount ?? 0) > 0)
  const canMove =
    sources.length > 0 &&
    rows.some(
      (row) =>
        row.flexible &&
        !row.archived &&
        sources.some((source) => source.categoryId !== row.categoryId),
    )

  return (
    <section aria-labelledby={HEADING_ID} className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h2
          className="text-lg font-normal tracking-tight text-ink"
          id={HEADING_ID}
        >
          Amplop
        </h2>
        <p className="text-sm text-ink-muted">
          {projected
            ? 'Jatah default tiap kategori. Server membuat jatah periode berikutnya dari sini saat kamu online.'
            : 'Bagi dana fleksibel ke kategori. Jatah hanya berlaku untuk periode ini.'}
        </p>
      </div>

      {fund === null ? (
        <p className={noticeClass} role="status">
          Isi pemasukan bulanan dulu untuk mengatur jatah.
        </p>
      ) : (
        <FundSummary fund={fund} total={total} />
      )}

      {overAllocated && fund !== null ? (
        <p className={noticeClass} role="status">
          Total jatah melebihi dana fleksibel{' '}
          {formatRupiah(total - Math.max(fund, 0))}. Kamu tetap bisa mencatat
          pengeluaran. Turunkan jatah atau pindahkan agar pas.
        </p>
      ) : null}

      {categories !== 'ready' ? (
        <p className="py-3 text-sm text-ink-muted" role="status">
          {categories === 'loading'
            ? 'Memuat kategori…'
            : 'Kategori belum bisa dimuat, jadi jatah belum bisa ditampilkan.'}
        </p>
      ) : rows.length === 0 ? (
        <p className="py-3 text-sm text-ink-muted">
          Belum ada kategori fleksibel. Tambahkan di layar Kategori.
        </p>
      ) : (
        <>
          {/* F06-4: peringatan saja; pencatatan tidak pernah diblokir. */}
          {exhausted.length > 0 ? (
            <p className={noticeClass} role="status">
              Jatah {nameList.format(exhausted.map((row) => row.name))} sudah
              habis. Kamu tetap bisa mencatat pengeluaran.
            </p>
          ) : null}
          <ListGroup>
            {rows.map((row) => (
              <ListItem
                key={row.categoryId}
                subtitle={subtitleOf(row, usage.get(row.categoryId))}
                title={row.name}
                trailing={
                  row.amount === null ? (
                    <span className="text-ink-muted">Belum diatur</span>
                  ) : (
                    formatRupiah(row.amount)
                  )
                }
                onClick={editable ? () => onSelect(row) : undefined}
              />
            ))}
          </ListGroup>
        </>
      )}

      {rows.length > 0 && !projected ? (
        <Button
          disabled={!editable || !canMove}
          variant="outline"
          onClick={onMove}
        >
          Pindahkan jatah
        </Button>
      ) : null}
      {editable && !canMove && rows.length > 0 && !projected ? (
        <p className="text-center text-xs text-ink-muted">
          Atur jatah di dua kategori fleksibel agar bisa saling memindahkan.
        </p>
      ) : null}
    </section>
  )
}

function subtitleOf(row: EnvelopeRow, usage: EnvelopeUsage | undefined) {
  if (!row.flexible)
    return <StatusBadge tone="warn">Bukan fleksibel lagi</StatusBadge>

  const archived = row.archived ? <StatusBadge>Diarsipkan</StatusBadge> : null

  if (!usage) return archived ?? undefined

  const over = usage.remaining < 0

  return (
    <span className="mt-1 flex flex-col gap-2 whitespace-normal">
      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="tabular-nums">
          Terpakai {formatRupiah(usage.used)} ·{' '}
          <span className={cx(over && 'font-medium text-danger')}>
            {over
              ? `Lebih ${formatRupiah(-usage.remaining)}`
              : `Sisa ${formatRupiah(usage.remaining)}`}
          </span>
        </span>
        {usage.exhausted ? (
          <StatusBadge tone={over ? 'bad' : 'warn'}>Jatah habis</StatusBadge>
        ) : null}
        {archived}
      </span>
      {/* Visual saja: angka di atas sudah dibacakan bersama tombol baris. */}
      <span
        aria-hidden="true"
        className="block h-2 overflow-hidden rounded-full bg-surface-muted"
      >
        <span
          className={cx(
            'block h-full rounded-full',
            over ? 'bg-danger' : usage.exhausted ? 'bg-warn' : 'bg-brand',
          )}
          style={{ width: `${Math.min(usage.percent, 100)}%` }}
        />
      </span>
    </span>
  )
}

function FundSummary({ fund, total }: { fund: number; total: number }) {
  const left = Math.max(fund, 0) - total
  const over = left < 0

  return (
    <dl
      className={cx(cardClass, 'grid grid-cols-[1fr_auto] gap-y-2 p-5 text-sm')}
    >
      <dt className="pr-4 text-ink-muted">Dana fleksibel</dt>
      <dd className="text-right text-ink tabular-nums">{formatRupiah(fund)}</dd>
      <dt className="pr-4 text-ink-muted">Sudah dijatah</dt>
      <dd className="text-right text-ink tabular-nums">
        {formatRupiah(total)}
      </dd>
      <dt className="border-t border-line pt-2 pr-4 text-ink">
        {over ? 'Kelebihan' : 'Belum dijatah'}
      </dt>
      <dd
        className={cx(
          'border-t border-line pt-2 text-right tabular-nums',
          over ? 'font-medium text-warn-ink' : 'text-ink',
        )}
      >
        {formatRupiah(Math.abs(left))}
      </dd>
    </dl>
  )
}
