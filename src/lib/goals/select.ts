import type { GoalDto, GoalStatus } from '#/types/api/goal'

/** Mengganti target dengan `id` sama, atau menambahkannya di akhir (urutan `createdAt`). */
export function upsertGoal(goals: GoalDto[], goal: GoalDto): GoalDto[] {
  return goals.some((existing) => existing.id === goal.id)
    ? goals.map((existing) => (existing.id === goal.id ? goal : existing))
    : [...goals, goal]
}

export function filterGoals(goals: GoalDto[], status: GoalStatus): GoalDto[] {
  if (status === 'all') return goals

  return goals.filter(
    (goal) => (goal.archivedAt === null) === (status === 'active'),
  )
}

/** Target utama yang aktif, atau `null` (BR: paling banyak satu). */
export function findPrimaryGoal(goals: GoalDto[]): GoalDto | null {
  return (
    goals.find((goal) => goal.isPrimary && goal.archivedAt === null) ?? null
  )
}
