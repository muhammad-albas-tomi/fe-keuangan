import type { GoalFormErrors, GoalFormValues } from '#/components/budget'
import type { GoalFormErrors as ServerGoalErrors } from '#/lib/goals/errors'
import type {
  GoalCreateInput,
  GoalDto,
  GoalUpdateInput,
} from '#/types/api/goal'

/** Target tabungan aktif yang diisi di langkah 3: yang utama dulu. */
export function findOnboardingGoal(
  goals: ReadonlyArray<GoalDto>,
): GoalDto | null {
  const savings = goals.filter(
    (goal) => goal.type === 'savings' && goal.archivedAt === null,
  )

  return savings.find((goal) => goal.isPrimary) ?? savings.at(0) ?? null
}

export function goalToFormValues(goal: GoalDto): GoalFormValues {
  return {
    type: 'savings',
    name: goal.name,
    targetAmount: goal.targetAmount,
    savedAmount: goal.savedAmount === 0 ? null : goal.savedAmount,
    deadline: goal.deadline ?? '',
  }
}

/** Hanya field yang berubah (PATCH); kosong berarti tidak ada yang perlu dikirim. */
export function diffGoal(
  goal: GoalDto,
  input: GoalCreateInput,
): GoalUpdateInput {
  const patch: GoalUpdateInput = {}

  if (input.name !== goal.name) patch.name = input.name
  if (input.targetAmount !== goal.targetAmount) {
    patch.targetAmount = input.targetAmount
  }
  if ((input.savedAmount ?? 0) !== goal.savedAmount) {
    patch.savedAmount = input.savedAmount ?? 0
  }
  if ((input.deadline ?? null) !== goal.deadline) {
    patch.deadline = input.deadline ?? null
  }
  if (!goal.isPrimary) patch.isPrimary = true

  return patch
}

/** `type` bukan isian di langkah ini, jadi errornya jadi pesan form. */
export function toGoalFormErrors(errors: ServerGoalErrors): GoalFormErrors {
  const { type, ...rest } = errors

  return type === undefined ? rest : { ...rest, form: rest.form ?? type }
}
