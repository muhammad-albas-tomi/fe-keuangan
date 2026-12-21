import type { GoalContext, GoalFormValues } from '#/components/budget'
import { toLocalDate } from '#/shared/budget-engine/budget-engine'
import type { BudgetDto } from '#/types/api/budget'
import type {
  GoalCreateInput,
  GoalDto,
  GoalUpdateInput,
} from '#/types/api/goal'
import type { UserDto } from '#/types/api/user'

/** F03-3: paling banyak 3 target aktif. */
export const ACTIVE_GOAL_LIMIT = 3

/** Zona waktu dan hari mulai periode bawaan akun (D-06). */
const DEFAULT_TIMEZONE = 'Asia/Jakarta'
const DEFAULT_PERIOD_START_DAY = 1

/**
 * Konteks pratinjau GoalForm: pemasukan dan tagihan dari anggaran periode
 * berjalan, hari ini menurut zona waktu pengguna. Tanpa anggaran, `income`
 * null sehingga BR-5 dilewati di klien (A-20) dan server yang memutuskan.
 */
export function goalContext(
  budget: BudgetDto | null | undefined,
  user: Pick<UserDto, 'timezone' | 'periodStartDay'> | null,
  now: Date = new Date(),
): GoalContext {
  return {
    income: budget?.income ?? null,
    fixedTotal: budget?.fixedTotal ?? 0,
    today: toLocalDate({
      instant: now.toISOString(),
      timeZone: user?.timezone ?? DEFAULT_TIMEZONE,
    }),
    periodStartDay: user?.periodStartDay ?? DEFAULT_PERIOD_START_DAY,
  }
}

export function toGoalFormValues(goal: GoalDto): GoalFormValues {
  return {
    type: goal.type,
    name: goal.name,
    targetAmount: goal.targetAmount,
    savedAmount: goal.type === 'savings' ? goal.savedAmount : null,
    deadline: goal.deadline ?? '',
  }
}

/**
 * Konteks untuk mengubah target. Tenggat yang sudah lewat setelah target
 * dibuat tetap sah (A-21), jadi selama tenggat tidak disentuh hari ini
 * dianggap hari tenggat itu supaya nama atau jumlah tetap bisa diubah.
 */
export function editContext(
  goal: GoalDto,
  deadline: string,
  context: GoalContext,
): GoalContext {
  const unchangedPast =
    goal.deadline !== null &&
    deadline === goal.deadline &&
    goal.deadline < context.today

  return unchangedPast
    ? { ...context, today: goal.deadline as string }
    : context
}

/** Hanya field yang berubah (PATCH); tipe tidak bisa diubah. */
export function diffGoal(
  goal: GoalDto,
  input: GoalCreateInput,
): GoalUpdateInput {
  const patch: GoalUpdateInput = {}

  if (input.name !== goal.name) patch.name = input.name
  if (input.targetAmount !== goal.targetAmount) {
    patch.targetAmount = input.targetAmount
  }

  if (goal.type === 'savings') {
    if (
      input.savedAmount !== undefined &&
      input.savedAmount !== goal.savedAmount
    ) {
      patch.savedAmount = input.savedAmount
    }
    if (input.deadline && input.deadline !== goal.deadline) {
      patch.deadline = input.deadline
    }
  }

  return patch
}

/** Utama dahulu, sisanya mengikuti urutan dari server. */
export function sortActiveGoals(goals: GoalDto[]): GoalDto[] {
  return [...goals].sort(
    (left, right) => Number(right.isPrimary) - Number(left.isPrimary),
  )
}
