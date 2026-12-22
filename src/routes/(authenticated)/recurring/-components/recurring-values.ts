import {
  NOTE_MAX_LENGTH,
  isLocalDate,
  resolveDefaultAccountId,
  shiftLocalDate,
} from '#/components/transactions/transaction-values'
import type {
  RecurringField,
  RecurringFormErrors,
} from '#/lib/recurring/errors'
import type { AccountDto } from '#/types/api/account'
import type {
  RecurringFrequency,
  RecurringRuleDto,
  RecurringRuleInput,
  RecurringRuleUpdateInput,
  RecurringType,
} from '#/types/api/recurring'
import type { LocalDate } from '#/types/api/transaction'

/** A-S3-5: paling banyak 50 aturan (aktif dan dijeda) per pengguna. */
export const RECURRING_RULE_LIMIT = 50
export const RECURRING_NAME_MAX_LENGTH = 50

/** Tanggal ini ke atas tidak ada di sebagian bulan (F08-5: hari terakhir). */
const SHORT_MONTH_FROM_DAY = 29

/** Indeks = `dayOfWeek` ISO (1 = Senin … 7 = Minggu). */
export const WEEKDAY_NAMES = [
  '',
  'Senin',
  'Selasa',
  'Rabu',
  'Kamis',
  'Jumat',
  'Sabtu',
  'Minggu',
] as const

export const TYPE_LABEL: Record<RecurringType, string> = {
  expense: 'Pengeluaran',
  income: 'Pemasukan',
}

export const FREQUENCY_LABEL: Record<RecurringFrequency, string> = {
  daily: 'Harian',
  weekly: 'Mingguan',
  monthly: 'Bulanan',
}

type Schedule = Pick<
  RecurringRuleInput,
  'frequency' | 'dayOfWeek' | 'dayOfMonth'
>

/** "Setiap hari", "Setiap Senin", "Setiap bulan tanggal 31 (bulan pendek: hari terakhir)". */
export function describeSchedule({
  frequency,
  dayOfWeek,
  dayOfMonth,
}: Schedule): string {
  if (frequency === 'daily') return 'Setiap hari'
  if (frequency === 'weekly') return `Setiap ${WEEKDAY_NAMES[dayOfWeek ?? 0]}`

  const day = dayOfMonth ?? 0

  return day >= SHORT_MONTH_FROM_DAY
    ? `Setiap bulan tanggal ${day} (bulan pendek: hari terakhir)`
    : `Setiap bulan tanggal ${day}`
}

function utcDate(date: LocalDate): Date {
  const [year, month, day] = date.split('-').map(Number)

  return new Date(Date.UTC(year, month - 1, day))
}

const sameYearFormatter = new Intl.DateTimeFormat('id-ID', {
  weekday: 'long',
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
})
const otherYearFormatter = new Intl.DateTimeFormat('id-ID', {
  weekday: 'long',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
})

/** "Hari ini", "Besok", "Jumat, 25 Des" (tahun ini), atau "Jumat, 1 Jan 2027". */
export function formatFriendlyDate(date: LocalDate, today: LocalDate): string {
  if (date === today) return 'Hari ini'
  if (date === shiftLocalDate(today, 1)) return 'Besok'

  const formatter =
    date.slice(0, 4) === today.slice(0, 4)
      ? sameYearFormatter
      : otherYearFormatter

  return formatter.format(utcDate(date))
}

/** `dayOfWeek` ISO dari tanggal lokal (1 = Senin … 7 = Minggu). */
export function isoWeekday(date: LocalDate): number {
  return utcDate(date).getUTCDay() || 7
}

export type RecurringFormValues = {
  name: string
  type: RecurringType
  accountId: string | null
  categoryId: string | null
  amount: number | null
  note: string
  frequency: RecurringFrequency
  dayOfWeek: number | null
  dayOfMonth: number | null
  startOn: string
}

/** Aturan baru: bulanan pada tanggal hari ini, mulai hari ini. */
export function newRecurringValues(
  accounts: ReadonlyArray<AccountDto>,
  today: LocalDate,
): RecurringFormValues {
  return {
    name: '',
    type: 'expense',
    accountId: resolveDefaultAccountId(accounts, null),
    categoryId: null,
    amount: null,
    note: '',
    frequency: 'monthly',
    dayOfWeek: null,
    dayOfMonth: Number(today.slice(8, 10)),
    startOn: today,
  }
}

/**
 * Nilai form untuk mengubah aturan. Tanggal mulai yang sudah lewat diganti
 * hari ini: field itu hanya muncul (dan dikirim) bila jadwal diubah, dan
 * server menolak tanggal mulai sebelum hari ini.
 */
export function toRecurringValues(
  rule: RecurringRuleDto,
  today: LocalDate,
): RecurringFormValues {
  return {
    name: rule.name,
    type: rule.type,
    accountId: rule.accountId,
    categoryId: rule.categoryId,
    amount: rule.amount,
    note: rule.note ?? '',
    frequency: rule.frequency,
    dayOfWeek: rule.dayOfWeek,
    dayOfMonth: rule.dayOfMonth,
    startOn: rule.startOn < today ? today : rule.startOn,
  }
}

/** Mengganti frekuensi; hari yang belum dipilih diisi dari tanggal mulai. */
export function withFrequency(
  values: RecurringFormValues,
  frequency: RecurringFrequency,
  today: LocalDate,
): RecurringFormValues {
  const anchor = isLocalDate(values.startOn) ? values.startOn : today

  return {
    ...values,
    frequency,
    dayOfWeek:
      frequency === 'weekly'
        ? (values.dayOfWeek ?? isoWeekday(anchor))
        : values.dayOfWeek,
    dayOfMonth:
      frequency === 'monthly'
        ? (values.dayOfMonth ?? Number(anchor.slice(8, 10)))
        : values.dayOfMonth,
  }
}

/** Field jadwal yang benar-benar dipakai frekuensi terpilih. */
function scheduleOf(values: Schedule): Schedule {
  return {
    frequency: values.frequency,
    dayOfWeek: values.frequency === 'weekly' ? values.dayOfWeek : null,
    dayOfMonth: values.frequency === 'monthly' ? values.dayOfMonth : null,
  }
}

/** `true` bila frekuensi atau hari jadwal berbeda dari aturan tersimpan. */
export function isScheduleChanged(
  rule: RecurringRuleDto,
  values: RecurringFormValues,
): boolean {
  const next = scheduleOf(values)

  return (
    next.frequency !== rule.frequency ||
    next.dayOfWeek !== rule.dayOfWeek ||
    next.dayOfMonth !== rule.dayOfMonth
  )
}

/** Field yang tampil di form untuk nilai saat ini. */
export function visibleFields(
  values: RecurringFormValues,
  showStartOn: boolean,
): Set<RecurringField> {
  const fields = new Set<RecurringField>([
    'name',
    'type',
    'accountId',
    'amount',
    'note',
    'frequency',
  ])

  if (values.type === 'expense') fields.add('categoryId')
  if (values.frequency === 'weekly') fields.add('dayOfWeek')
  if (values.frequency === 'monthly') fields.add('dayOfMonth')
  if (showStartOn) fields.add('startOn')

  return fields
}

/**
 * Error untuk field yang tidak sedang tampil dipindah ke pesan form agar
 * tidak hilang tanpa terlihat.
 */
export function placeErrors(
  errors: RecurringFormErrors,
  visible: ReadonlySet<RecurringField>,
): RecurringFormErrors {
  const placed: RecurringFormErrors = {}

  for (const [key, message] of Object.entries(errors) as Array<
    [RecurringField | 'form', string]
  >) {
    const target = key !== 'form' && visible.has(key) ? key : 'form'

    placed[target] ??= message
  }

  return placed
}

/**
 * Memvalidasi isian (kontrak §3) dan membentuk `RecurringRuleInput`.
 * `checkStartOn: false` saat mengubah tanpa mengubah jadwal: tanggal mulai
 * tidak tampil dan tidak dikirim.
 */
export function validateRecurringForm(
  values: RecurringFormValues,
  context: { today: LocalDate; checkStartOn: boolean },
):
  | { ok: true; input: RecurringRuleInput }
  | { ok: false; errors: RecurringFormErrors } {
  const errors: RecurringFormErrors = {}
  const name = values.name.trim()
  const note = values.note.trim()
  const schedule = scheduleOf(values)

  if (name === '') errors.name = 'Isi nama transaksi berulang.'
  else if (name.length > RECURRING_NAME_MAX_LENGTH) {
    errors.name = `Nama maksimal ${RECURRING_NAME_MAX_LENGTH} karakter.`
  }

  if (values.accountId === null) errors.accountId = 'Pilih akunnya.'

  if (values.type === 'expense' && values.categoryId === null) {
    errors.categoryId = 'Pilih kategorinya.'
  }

  if (values.amount === null || values.amount < 1) {
    errors.amount = 'Isi nominalnya, minimal Rp 1.'
  }

  if (note.length > NOTE_MAX_LENGTH) {
    errors.note = `Catatan maksimal ${NOTE_MAX_LENGTH} karakter.`
  }

  if (schedule.frequency === 'weekly' && schedule.dayOfWeek === null) {
    errors.dayOfWeek = 'Pilih harinya.'
  }

  if (schedule.frequency === 'monthly' && schedule.dayOfMonth === null) {
    errors.dayOfMonth = 'Pilih tanggalnya.'
  }

  if (context.checkStartOn) {
    if (!isLocalDate(values.startOn)) {
      errors.startOn = 'Isi tanggal yang valid.'
    } else if (values.startOn < context.today) {
      errors.startOn = 'Tanggal mulai tidak boleh sebelum hari ini.'
    }
  }

  if (
    Object.keys(errors).length > 0 ||
    values.accountId === null ||
    values.amount === null
  ) {
    return { ok: false, errors }
  }

  return {
    ok: true,
    input: {
      name,
      type: values.type,
      accountId: values.accountId,
      categoryId: values.type === 'expense' ? values.categoryId : null,
      amount: values.amount,
      note: note === '' ? null : note,
      ...schedule,
      startOn: values.startOn,
    },
  }
}

/**
 * Hanya field yang berubah (PATCH, kontrak #26); `type` tidak pernah dikirim.
 * `startOn` hanya ikut bila jadwal diubah.
 */
export function diffRecurring(
  rule: RecurringRuleDto,
  input: RecurringRuleInput,
): RecurringRuleUpdateInput {
  const patch: RecurringRuleUpdateInput = {}

  if (input.name !== rule.name) patch.name = input.name
  if (input.accountId !== rule.accountId) patch.accountId = input.accountId
  if (input.categoryId !== rule.categoryId) patch.categoryId = input.categoryId
  if (input.amount !== rule.amount) patch.amount = input.amount
  if (input.note !== rule.note) patch.note = input.note
  if (input.frequency !== rule.frequency) patch.frequency = input.frequency
  if (input.dayOfWeek !== rule.dayOfWeek) patch.dayOfWeek = input.dayOfWeek
  if (input.dayOfMonth !== rule.dayOfMonth) patch.dayOfMonth = input.dayOfMonth

  const scheduleChanged =
    patch.frequency !== undefined ||
    patch.dayOfWeek !== undefined ||
    patch.dayOfMonth !== undefined

  if (scheduleChanged && input.startOn !== rule.startOn) {
    patch.startOn = input.startOn
  }

  return patch
}

/** Aktif urut jatuh tempo terdekat (seri: nama); dijeda mengikuti urutan server. */
export function groupRules(rules: ReadonlyArray<RecurringRuleDto>): {
  active: RecurringRuleDto[]
  paused: RecurringRuleDto[]
} {
  const active = rules
    .filter((rule) => rule.pausedAt === null)
    .sort(
      (a, b) =>
        (a.nextRunOn ?? '9999-12-31').localeCompare(
          b.nextRunOn ?? '9999-12-31',
        ) || a.name.localeCompare(b.name, 'id-ID'),
    )

  return { active, paused: rules.filter((rule) => rule.pausedAt !== null) }
}
