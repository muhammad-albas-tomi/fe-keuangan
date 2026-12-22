import { useMemo, useRef, useState } from 'react'

import { Button, ConfirmDialog, EmptyState } from '#/components/ui'
import { noticeClass, pageTitleClass } from '#/components/ui/cx'
import { useAccounts } from '#/lib/accounts/queries'
import { useAuth } from '#/lib/auth/context'
import { useCategories } from '#/lib/categories/queries'
import { resolveTimeZone, useToday } from '#/lib/daily-limit/today'
import { mapRecurringError } from '#/lib/recurring/errors'
import {
  useDeleteRecurring,
  usePauseRecurring,
  useRecurringRules,
  useSaveRecurring,
} from '#/lib/recurring/queries'
import type { RecurringRuleDto } from '#/types/api/recurring'
import type { LocalDate } from '#/types/api/transaction'

import { RecurringCard } from './recurring-card'
import { RecurringFormSheet } from './recurring-form-sheet'
import { RECURRING_RULE_LIMIT, groupRules } from './recurring-values'

const NOTICE_ID = 'recurring-notice'

// `id: null` = aturan baru. Aturan dicari ulang dari data terbaru agar sheet
// dan dialog tidak menampilkan salinan usang.
type Editor = { id: string | null } | null

export function RecurringPage() {
  // Daftar lengkap bawaan (`status=all`) agar cache offline terisi; aktif dan
  // dijeda dipisah di klien.
  const query = useRecurringRules()
  const accountsQuery = useAccounts()
  const categoriesQuery = useCategories()
  const timeZone = useAuth((store) => store.user?.timezone)
  const today = useToday(resolveTimeZone(timeZone))
  const save = useSaveRecurring()
  const pause = usePauseRecurring()
  const remove = useDeleteRecurring()
  const [editor, setEditor] = useState<Editor>(null)
  const [confirmingId, setConfirmingId] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | undefined>()
  // Ref, bukan state: dua ketukan dalam satu tick belum melihat `isPending`.
  const actingRef = useRef(false)

  const rules = query.data?.rules
  const { active, paused } = useMemo(() => groupRules(rules ?? []), [rules])
  const accountNames = useMemo(
    () =>
      new Map(
        accountsQuery.data?.accounts.map(({ id, name }) => [id, name] as const),
      ),
    [accountsQuery.data],
  )
  const categoryNames = useMemo(
    () =>
      new Map(
        categoriesQuery.data?.categories.map(
          ({ id, name }) => [id, name] as const,
        ),
      ),
    [categoriesQuery.data],
  )

  const limitReached = (rules?.length ?? 0) >= RECURRING_RULE_LIMIT
  const busy = save.isPending || pause.isPending || remove.isPending
  // A-S3-4: aturan hanya diubah online dan bila daftar berasal dari server.
  const disabled = query.readOnly || busy

  const findRule = (id: string | null) =>
    id === null ? null : (rules?.find((rule) => rule.id === id) ?? null)
  const editing = editor ? findRule(editor.id) : null
  const confirmRule = findRule(confirmingId)

  async function run(action: () => Promise<unknown>) {
    if (actingRef.current) return

    actingRef.current = true
    setActionError(undefined)

    try {
      await action()
    } catch (error) {
      setActionError(Object.values(mapRecurringError(error))[0])
    } finally {
      actingRef.current = false
    }
  }

  function togglePause(rule: RecurringRuleDto) {
    void run(() =>
      pause.mutateAsync({ id: rule.id, paused: rule.pausedAt === null }),
    )
  }

  async function handleConfirmDelete() {
    if (!confirmRule) return

    await run(() => remove.mutateAsync(confirmRule.id))
    setConfirmingId(null)
  }

  const cardProps = {
    today,
    disabled,
    onEdit: (rule: RecurringRuleDto) => setEditor({ id: rule.id }),
    onTogglePause: togglePause,
    onDelete: (rule: RecurringRuleDto) => setConfirmingId(rule.id),
    accountNames,
    categoryNames,
  }

  return (
    <div className="flex flex-1 flex-col gap-5">
      <header className="flex items-center justify-between gap-3">
        <h1 className={pageTitleClass}>Transaksi berulang</h1>
        <Button
          aria-describedby={
            query.readOnly || limitReached ? NOTICE_ID : undefined
          }
          disabled={disabled || limitReached || rules === undefined}
          onClick={() => setEditor({ id: null })}
        >
          <PlusIcon />
          Tambah
        </Button>
      </header>

      {rules && (query.readOnly || limitReached) ? (
        <div className={noticeClass} id={NOTICE_ID} role="status">
          {query.readOnly ? (
            <p>
              {query.data?.source === 'cache' && navigator.onLine
                ? 'Server belum bisa dijangkau, jadi daftar diambil dari perangkat. Transaksi berulang hanya bisa dilihat sementara.'
                : 'Kamu sedang offline. Transaksi berulang hanya bisa dilihat; menambah, mengubah, menjeda, atau menghapus butuh koneksi internet.'}
            </p>
          ) : (
            <p>
              Sudah ada {RECURRING_RULE_LIMIT} transaksi berulang, batas
              maksimal. Hapus satu aturan untuk menambah yang baru.
            </p>
          )}
        </div>
      ) : null}

      {actionError ? (
        <p className="text-sm text-danger" role="alert">
          {actionError}
        </p>
      ) : null}

      {query.isPending ? <RecurringSkeleton /> : null}

      {query.isError ? (
        <EmptyState
          action={
            <Button variant="secondary" onClick={() => void query.refetch()}>
              Coba lagi
            </Button>
          }
          description="Periksa koneksi internet, lalu muat ulang."
          title="Transaksi berulang belum bisa dimuat"
        />
      ) : null}

      {rules ? (
        rules.length === 0 ? (
          query.readOnly ? (
            <EmptyState
              description="Sambungkan ke internet sekali untuk memuat transaksi berulang ke perangkat ini."
              title="Belum ada data tersimpan"
            />
          ) : (
            <EmptyState
              action={
                <Button onClick={() => setEditor({ id: null })}>
                  Tambah transaksi berulang
                </Button>
              }
              description="Catat tagihan, langganan, atau gaji rutin sekali. Aplikasi mencatatnya otomatis setiap jatuh tempo."
              title="Belum ada transaksi berulang"
            />
          )
        ) : (
          <>
            <RuleSection
              empty="Tidak ada transaksi berulang yang aktif."
              rules={active}
              title="Aktif"
              {...cardProps}
            />
            {paused.length > 0 ? (
              <RuleSection
                empty=""
                rules={paused}
                title="Dijeda"
                {...cardProps}
              />
            ) : null}
          </>
        )
      ) : null}

      {editor && (editor.id === null || editing) ? (
        <RecurringFormSheet
          key={editor.id ?? 'new'}
          rule={editing}
          today={today}
          onClose={() => setEditor(null)}
        />
      ) : null}

      <ConfirmDialog
        confirmLabel="Hapus"
        description="Aturan ini berhenti membuat transaksi baru. Transaksi yang sudah dibuat tetap ada di riwayat."
        destructive
        open={confirmRule !== null}
        pending={remove.isPending}
        title={confirmRule ? `Hapus "${confirmRule.name}"?` : ''}
        onCancel={() => setConfirmingId(null)}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  )
}

interface RuleSectionProps {
  title: string
  empty: string
  rules: RecurringRuleDto[]
  today: LocalDate
  disabled: boolean
  accountNames: ReadonlyMap<string, string>
  categoryNames: ReadonlyMap<string, string>
  onEdit: (rule: RecurringRuleDto) => void
  onTogglePause: (rule: RecurringRuleDto) => void
  onDelete: (rule: RecurringRuleDto) => void
}

function RuleSection({
  title,
  empty,
  rules,
  accountNames,
  categoryNames,
  ...cardProps
}: RuleSectionProps) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-sm font-medium text-ink-muted">
        {title} ({rules.length})
      </h2>
      {rules.length > 0 ? (
        <ul className="flex flex-col gap-3">
          {rules.map((rule) => (
            <RecurringCard
              accountName={accountNames.get(rule.accountId)}
              categoryName={
                rule.categoryId === null
                  ? undefined
                  : categoryNames.get(rule.categoryId)
              }
              key={rule.id}
              rule={rule}
              {...cardProps}
            />
          ))}
        </ul>
      ) : (
        <p className="text-sm text-ink-muted">{empty}</p>
      )}
    </section>
  )
}

function RecurringSkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col gap-3" role="status">
      <span className="sr-only">Memuat transaksi berulang…</span>
      {[0, 1].map((row) => (
        <div
          className="h-40 rounded-card bg-surface-muted motion-safe:animate-pulse"
          key={row}
        />
      ))}
    </div>
  )
}

function PlusIcon() {
  return (
    <svg
      aria-hidden="true"
      className="size-4"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeWidth="2"
      viewBox="0 0 24 24"
    >
      <path d="M12 5v14M5 12h14" />
    </svg>
  )
}
