import type { AccountDto } from '#/types/api/account'
import type { CategoryDto } from '#/types/api/category'
import type {
  LocalDate,
  TransactionInput,
  TransactionType,
} from '#/types/api/transaction'

/** Jenis yang bisa dicatat lewat form; transfer punya layar sendiri. */
export type TransactionFormKind = Extract<TransactionType, 'expense' | 'income'>

export const NOTE_MAX_LENGTH = 200
export const MIN_OCCURRED_ON: LocalDate = '2000-01-01'

const LOCAL_DATE = /^(\d{4})-(\d{2})-(\d{2})$/

function pad(value: number, width = 2) {
  return String(value).padStart(width, '0')
}

/**
 * Waktu perangkat sebagai ISO 8601 ber-offset (`2026-12-21T09:30:00.000+07:00`).
 * Dihitung dari offset perangkat dengan aritmetika UTC agar tidak bergantung
 * pada zona waktu proses.
 */
export function toOffsetISOString(date: Date): string {
  const offsetMinutes = -date.getTimezoneOffset()
  const shifted = new Date(date.getTime() + offsetMinutes * 60_000)
  const sign = offsetMinutes >= 0 ? '+' : '-'
  const abs = Math.abs(offsetMinutes)

  return (
    `${pad(shifted.getUTCFullYear(), 4)}-${pad(shifted.getUTCMonth() + 1)}-${pad(shifted.getUTCDate())}` +
    `T${pad(shifted.getUTCHours())}:${pad(shifted.getUTCMinutes())}:${pad(shifted.getUTCSeconds())}.${pad(shifted.getUTCMilliseconds(), 3)}` +
    `${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`
  )
}

/** `true` bila `value` tanggal kalender nyata berformat `YYYY-MM-DD`. */
export function isLocalDate(value: string): value is LocalDate {
  const match = LOCAL_DATE.exec(value)

  if (!match) return false

  const [year, month, day] = [
    Number(match[1]),
    Number(match[2]),
    Number(match[3]),
  ]
  const probe = new Date(Date.UTC(year, month - 1, day))

  return (
    probe.getUTCFullYear() === year &&
    probe.getUTCMonth() === month - 1 &&
    probe.getUTCDate() === day
  )
}

/** Menggeser tanggal lokal sebanyak `days` hari (boleh negatif). */
export function shiftLocalDate(date: LocalDate, days: number): LocalDate {
  const [year, month, day] = date.split('-').map(Number)

  return new Date(Date.UTC(year, month - 1, day + days))
    .toISOString()
    .slice(0, 10)
}

const dateFormatter = new Intl.DateTimeFormat('id-ID', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
})

/** `2026-12-21` → `21 Des 2026`. */
export function formatLocalDate(date: LocalDate): string {
  const [year, month, day] = date.split('-').map(Number)

  return dateFormatter.format(new Date(Date.UTC(year, month - 1, day)))
}

const collator = new Intl.Collator('id-ID', { sensitivity: 'base' })

export type OrderedCategories = {
  /** Terakhir dipakai (bila ada), lalu kategori fleksibel urut nama. */
  primary: CategoryDto[]
  /** Kategori tetap (tagihan) urut nama. */
  fixed: CategoryDto[]
}

/**
 * Kategori yang bisa dipilih: yang aktif, ditambah `selectedId` bila sudah
 * diarsipkan (edit transaksi lama). Kategori terakhir dipakai ditaruh paling
 * depan agar jadi ketukan terdekat; fleksibel di atas, tetap di bawah.
 */
export function orderCategories(
  categories: ReadonlyArray<CategoryDto>,
  lastUsedId: string | null | undefined,
  selectedId: string | null,
): OrderedCategories {
  const byName = (a: CategoryDto, b: CategoryDto) =>
    collator.compare(a.name, b.name)
  const selectable = categories.filter(
    (category) => category.archivedAt === null || category.id === selectedId,
  )
  const lastUsed = selectable.find((category) => category.id === lastUsedId)
  const rest = selectable.filter((category) => category !== lastUsed)

  return {
    primary: [
      ...(lastUsed ? [lastUsed] : []),
      ...rest.filter((category) => category.kind === 'flexible').sort(byName),
    ],
    fixed: rest.filter((category) => category.kind === 'fixed').sort(byName),
  }
}

/** Akun yang bisa dipilih: aktif, ditambah `selectedId` bila diarsipkan. */
export function selectableAccounts(
  accounts: ReadonlyArray<AccountDto>,
  selectedId: string | null,
): AccountDto[] {
  return accounts.filter(
    (account) => account.archivedAt === null || account.id === selectedId,
  )
}

/** Akun terakhir dipakai bila masih aktif, selain itu akun aktif pertama. */
export function resolveDefaultAccountId(
  accounts: ReadonlyArray<AccountDto>,
  lastUsedId: string | null | undefined,
): string | null {
  const active = accounts.filter((account) => account.archivedAt === null)

  const chosen =
    active.find((account) => account.id === lastUsedId) ?? active.at(0)

  return chosen?.id ?? null
}

export type TransactionFormValues = {
  type: TransactionFormKind
  amount: number | null
  accountId: string | null
  categoryId: string | null
  occurredOn: string
  note: string
}

export type TransactionFormField =
  'amount' | 'accountId' | 'categoryId' | 'occurredOn' | 'note'

export type TransactionFormErrors = Partial<
  Record<TransactionFormField, string>
>

/**
 * Memvalidasi isian form (§3.6) dan membentuk `TransactionInput` manual.
 * `occurredAt` diberikan pemanggil: waktu dicatat di perangkat.
 */
export function validateTransactionForm(
  values: TransactionFormValues,
  context: { today: LocalDate; occurredAt: string },
):
  | { ok: true; input: TransactionInput }
  | { ok: false; errors: TransactionFormErrors } {
  const errors: TransactionFormErrors = {}
  const note = values.note.trim()

  if (values.amount === null) errors.amount = 'Isi nominalnya dulu.'

  if (values.accountId === null) errors.accountId = 'Pilih akunnya.'

  if (values.type === 'expense' && values.categoryId === null) {
    errors.categoryId = 'Pilih kategorinya.'
  }

  if (!isLocalDate(values.occurredOn)) {
    errors.occurredOn = 'Isi tanggal yang valid.'
  } else if (values.occurredOn < MIN_OCCURRED_ON) {
    errors.occurredOn = 'Tanggal terlalu lama.'
  } else if (values.occurredOn > shiftLocalDate(context.today, 1)) {
    errors.occurredOn = 'Tanggal tidak boleh lebih dari besok.'
  }

  if (note.length > NOTE_MAX_LENGTH) {
    errors.note = `Catatan maksimal ${NOTE_MAX_LENGTH} karakter.`
  }

  if (
    Object.keys(errors).length > 0 ||
    values.amount === null ||
    values.accountId === null
  ) {
    return { ok: false, errors }
  }

  return {
    ok: true,
    input: {
      type: values.type,
      source: 'manual',
      accountId: values.accountId,
      toAccountId: null,
      categoryId: values.type === 'expense' ? values.categoryId : null,
      amount: values.amount,
      occurredOn: values.occurredOn,
      occurredAt: context.occurredAt,
      note: note === '' ? null : note,
    },
  }
}
