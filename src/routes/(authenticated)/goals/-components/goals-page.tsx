import { useState } from 'react'

import { Button, ConfirmDialog, EmptyState } from '#/components/ui'
import { focusRing, noticeClass, pageTitleClass } from '#/components/ui/cx'
import { useAuth } from '#/lib/auth/context'
import { useBudget } from '#/lib/budgets/queries'
import { mapGoalError } from '#/lib/goals/errors'
import {
  useArchiveGoal,
  useDeleteGoal,
  useGoals,
  useSaveGoal,
} from '#/lib/goals/queries'
import { filterGoals } from '#/lib/goals/select'
import type { GoalDto } from '#/types/api/goal'

import { DepositSheet } from './deposit-sheet'
import { GoalCard } from './goal-card'
import { GoalFormSheet } from './goal-form-sheet'
import { ACTIVE_GOAL_LIMIT, goalContext, sortActiveGoals } from './goal-values'

const NOTICE_ID = 'goals-notice'

// `id: null` = target baru. Target dicari ulang dari data terbaru agar sheet
// tidak menampilkan salinan usang.
type Editor =
  { kind: 'form'; id: string | null } | { kind: 'deposit'; id: string } | null
type Confirming = { kind: 'archive' | 'delete'; goalId: string } | null

export function GoalsPage() {
  const query = useGoals()
  const budgetQuery = useBudget()
  const user = useAuth((store) => store.user)
  const save = useSaveGoal()
  const archive = useArchiveGoal()
  const remove = useDeleteGoal()
  const [editor, setEditor] = useState<Editor>(null)
  const [confirming, setConfirming] = useState<Confirming>(null)
  const [showArchived, setShowArchived] = useState(false)
  const [actionError, setActionError] = useState<string | undefined>()

  const goals = query.data?.goals
  const active = goals ? sortActiveGoals(filterGoals(goals, 'active')) : []
  const archived = goals ? filterGoals(goals, 'archived') : []
  const limitReached = active.length >= ACTIVE_GOAL_LIMIT
  const busy = save.isPending || archive.isPending || remove.isPending
  // A-14: mutasi target hanya online dan hanya bila daftar berasal dari server.
  const disabled = query.readOnly || busy
  const addDisabled = disabled || limitReached

  const findGoal = (id: string | null) =>
    id === null ? null : (goals?.find((goal) => goal.id === id) ?? null)
  const editing = editor ? findGoal(editor.id) : null
  const confirmGoal = confirming ? findGoal(confirming.goalId) : null

  async function run(action: () => Promise<unknown>) {
    setActionError(undefined)

    try {
      await action()
    } catch (error) {
      setActionError(Object.values(mapGoalError(error))[0])
    }
  }

  function requestConfirm(kind: 'archive' | 'delete', goal: GoalDto) {
    setEditor(null)
    setConfirming({ kind, goalId: goal.id })
  }

  async function handleConfirm() {
    if (!confirming || !confirmGoal) return

    const { kind } = confirming

    setConfirming(null)
    await run(() =>
      kind === 'archive'
        ? archive.mutateAsync({ id: confirmGoal.id, archived: true })
        : remove.mutateAsync(confirmGoal.id),
    )
  }

  return (
    <div className="flex flex-1 flex-col gap-5">
      <header className="flex items-center justify-between gap-3">
        <h1 className={pageTitleClass}>Target</h1>
        <Button
          aria-describedby={
            query.readOnly || limitReached ? NOTICE_ID : undefined
          }
          disabled={addDisabled || goals === undefined}
          onClick={() => setEditor({ kind: 'form', id: null })}
        >
          <PlusIcon />
          Tambah target
        </Button>
      </header>

      {goals && (query.readOnly || limitReached) ? (
        <div
          className={`flex flex-col items-start gap-1 ${noticeClass}`}
          id={NOTICE_ID}
          role="status"
        >
          {query.readOnly ? (
            <p>
              {query.data?.source === 'cache' && navigator.onLine
                ? 'Server belum bisa dijangkau, jadi daftar diambil dari perangkat. Target hanya bisa dilihat sementara.'
                : 'Kamu sedang offline. Target tersimpan di perangkat dan hanya bisa dilihat; mengubahnya butuh koneksi internet.'}
            </p>
          ) : (
            <p>
              Maksimal {ACTIVE_GOAL_LIMIT} target aktif. Arsipkan atau hapus
              satu untuk menambah target baru.
            </p>
          )}
        </div>
      ) : null}

      {actionError ? (
        <p className="text-sm text-danger" role="alert">
          {actionError}
        </p>
      ) : null}

      {query.isPending ? <GoalsSkeleton /> : null}

      {query.isError ? (
        <EmptyState
          action={
            <Button variant="secondary" onClick={() => void query.refetch()}>
              Coba lagi
            </Button>
          }
          description="Periksa koneksi internet, lalu muat ulang."
          title="Target belum bisa dimuat"
        />
      ) : null}

      {goals ? (
        goals.length === 0 ? (
          query.readOnly ? (
            <EmptyState
              description="Sambungkan ke internet sekali untuk memuat target ke perangkat ini."
              title="Belum ada data tersimpan"
            />
          ) : (
            <EmptyState
              action={
                <Button onClick={() => setEditor({ kind: 'form', id: null })}>
                  Tambah target
                </Button>
              }
              description="Tetapkan target tabungan atau batas belanja bulanan agar batas harianmu ikut menyesuaikan."
              title="Belum ada target"
            />
          )
        ) : (
          <>
            <section className="flex flex-col gap-3">
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="text-sm font-medium text-ink-muted">Aktif</h2>
                <p className="text-sm text-ink-muted">
                  {active.length} dari {ACTIVE_GOAL_LIMIT}
                </p>
              </div>
              {active.length > 0 ? (
                <GoalList
                  disabled={disabled}
                  goals={active}
                  limitReached={limitReached}
                  onDelete={(goal) => requestConfirm('delete', goal)}
                  onDeposit={(goal) =>
                    setEditor({ kind: 'deposit', id: goal.id })
                  }
                  onEdit={(goal) => setEditor({ kind: 'form', id: goal.id })}
                  onMakePrimary={(goal) =>
                    void run(() =>
                      save.mutateAsync({
                        id: goal.id,
                        input: { isPrimary: true },
                      }),
                    )
                  }
                  onUnarchive={() => undefined}
                />
              ) : (
                <p className="text-sm text-ink-muted">
                  Tidak ada target aktif.
                </p>
              )}
            </section>

            {archived.length > 0 ? (
              <>
                <label
                  className={`flex min-h-11 items-center gap-3 text-sm text-ink ${focusRing}`}
                >
                  <input
                    checked={showArchived}
                    className="size-5 accent-brand"
                    role="switch"
                    type="checkbox"
                    onChange={(event) => setShowArchived(event.target.checked)}
                  />
                  Tampilkan diarsipkan ({archived.length})
                </label>

                {showArchived ? (
                  <section className="flex flex-col gap-3">
                    <h2 className="text-sm font-medium text-ink-muted">
                      Diarsipkan
                    </h2>
                    <GoalList
                      disabled={disabled}
                      goals={archived}
                      limitReached={limitReached}
                      onDelete={(goal) => requestConfirm('delete', goal)}
                      onDeposit={() => undefined}
                      onEdit={() => undefined}
                      onMakePrimary={() => undefined}
                      onUnarchive={(goal) =>
                        void run(() =>
                          archive.mutateAsync({
                            id: goal.id,
                            archived: false,
                          }),
                        )
                      }
                    />
                  </section>
                ) : null}
              </>
            ) : null}
          </>
        )
      ) : null}

      {editor?.kind === 'form' && (editor.id === null || editing) ? (
        <GoalFormSheet
          context={goalContext(budgetQuery.data?.budget, user)}
          goal={editing}
          key={editor.id ?? 'new'}
          onArchive={(goal) => requestConfirm('archive', goal)}
          onClose={() => setEditor(null)}
          onDelete={(goal) => requestConfirm('delete', goal)}
        />
      ) : null}

      {editor?.kind === 'deposit' && editing ? (
        <DepositSheet
          goal={editing}
          key={editing.id}
          onClose={() => setEditor(null)}
        />
      ) : null}

      <ConfirmDialog
        confirmLabel={confirming?.kind === 'delete' ? 'Hapus' : 'Arsipkan'}
        description={
          confirming?.kind === 'delete'
            ? 'Target dihapus permanen dan tidak bisa dikembalikan.'
            : 'Target disembunyikan dari daftar aktif. Kamu bisa membukanya lagi selama target aktif belum penuh.'
        }
        destructive={confirming?.kind === 'delete'}
        open={confirmGoal !== null}
        pending={busy}
        title={
          confirmGoal
            ? `${confirming?.kind === 'delete' ? 'Hapus' : 'Arsipkan'} "${confirmGoal.name}"?`
            : ''
        }
        onCancel={() => setConfirming(null)}
        onConfirm={() => void handleConfirm()}
      />
    </div>
  )
}

interface GoalListProps {
  goals: GoalDto[]
  disabled: boolean
  limitReached: boolean
  onEdit: (goal: GoalDto) => void
  onDeposit: (goal: GoalDto) => void
  onMakePrimary: (goal: GoalDto) => void
  onUnarchive: (goal: GoalDto) => void
  onDelete: (goal: GoalDto) => void
}

function GoalList({ goals, ...actions }: GoalListProps) {
  return (
    <ul className="flex flex-col gap-3">
      {goals.map((goal) => (
        <GoalCard goal={goal} key={goal.id} {...actions} />
      ))}
    </ul>
  )
}

function GoalsSkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col gap-3" role="status">
      <span className="sr-only">Memuat target…</span>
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
