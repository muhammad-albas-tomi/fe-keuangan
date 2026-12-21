import { NETWORK_ERROR_MESSAGE } from '#/lib/auth'
import { ApiError, getMessageByCode } from '#/lib/errors/api-error'
import type { AllocationDto } from '#/types/api/budget'
import type { CategoryDto } from '#/types/api/category'
import { formatRupiah } from '#/utils/rupiah'

export type EnvelopeRow = {
  categoryId: string
  name: string
  /** Jatah periode ini; `null` = belum diatur. */
  amount: number | null
  archived: boolean
  /** `false`: kategori berganti ke tetap setelah dijatah; jatahnya tinggal sisa (A-17). */
  flexible: boolean
}

const collator = new Intl.Collator('id-ID', { sensitivity: 'base' })

/**
 * Baris amplop: semua kategori fleksibel aktif, ditambah kategori lain yang
 * masih memegang jatah (diarsipkan atau berganti jenis) supaya total jatah
 * selalu bisa dijelaskan. Kategori fleksibel aktif di atas, lalu nama.
 */
export function buildEnvelopeRows(
  categories: readonly CategoryDto[],
  allocations: readonly AllocationDto[],
): EnvelopeRow[] {
  const amounts = new Map(
    allocations.map(({ categoryId, amount }) => [categoryId, amount]),
  )
  const rows: EnvelopeRow[] = []

  for (const category of categories) {
    const amount = amounts.get(category.id) ?? null
    const archived = category.archivedAt !== null
    const flexible = category.kind === 'flexible'

    if ((flexible && !archived) || amount !== null) {
      rows.push({
        categoryId: category.id,
        name: category.name,
        amount,
        archived,
        flexible,
      })
    }
  }

  return rows.sort(
    (a, b) =>
      Number(!a.flexible || a.archived) - Number(!b.flexible || b.archived) ||
      collator.compare(a.name, b.name),
  )
}

/** Jatah default kategori (D-11): isi periode baru yang dibuat server dari `monthlyLimit` (§3.5). */
export function defaultAllocations(
  categories: readonly CategoryDto[],
): AllocationDto[] {
  return categories.flatMap((category) =>
    category.kind === 'flexible' &&
    category.archivedAt === null &&
    category.monthlyLimit !== null
      ? [{ categoryId: category.id, amount: category.monthlyLimit }]
      : [],
  )
}

export function sumAllocations(allocations: readonly AllocationDto[]) {
  return allocations.reduce((total, { amount }) => total + amount, 0)
}

/**
 * Jatah tertinggi yang diterima untuk satu kategori: Σ setelah perubahan tidak
 * boleh melewati `max(F, 0)`, kecuali bila jatah tidak naik. Jadi menurunkan
 * atau mempertahankan jatah selalu boleh walau `overAllocated` (D-11).
 */
export function allocationCeiling(input: {
  fund: number
  total: number
  current: number
}) {
  const { fund, total, current } = input

  return Math.max(Math.max(fund, 0) - (total - current), current)
}

/** Pesan error untuk jatah satu kategori, atau `undefined` bila boleh disimpan. */
export function validateAllocation(input: {
  amount: number | null
  fund: number
  total: number
  current: number
}) {
  const { amount, fund, total, current } = input

  if (amount === null || amount < 1) {
    return 'Isi jatah minimal Rp 1, atau hapus jatah ini.'
  }

  const ceiling = allocationCeiling({ fund, total, current })

  if (amount > ceiling) {
    return `${getMessageByCode('allocationExceedsFund')} Maksimal ${formatRupiah(ceiling)} untuk kategori ini.`
  }

  return undefined
}

export type MoveField = 'fromCategoryId' | 'toCategoryId' | 'amount'

export type MoveErrors = Partial<Record<MoveField, string>>

/** Pesan error pindah jatah per field, atau objek kosong bila boleh dikirim. */
export function validateMove(input: {
  fromCategoryId: string
  toCategoryId: string
  amount: number | null
  rows: readonly EnvelopeRow[]
}): MoveErrors {
  const { fromCategoryId, toCategoryId, amount, rows } = input
  const errors: MoveErrors = {}

  if (fromCategoryId === '') errors.fromCategoryId = 'Pilih kategori asal.'
  if (toCategoryId === '') errors.toCategoryId = 'Pilih kategori tujuan.'
  else if (toCategoryId === fromCategoryId) {
    errors.toCategoryId = getMessageByCode('allocationSameCategory')
  }

  if (amount === null || amount < 1) {
    errors.amount = 'Isi jumlah yang dipindahkan, minimal Rp 1.'
  } else if (fromCategoryId !== '') {
    const available =
      rows.find((row) => row.categoryId === fromCategoryId)?.amount ?? 0

    if (amount > available) {
      errors.amount = `${getMessageByCode('allocationInsufficient')} Tersedia ${formatRupiah(available)}.`
    }
  }

  return errors
}

export type EnvelopeFormErrors = Partial<
  Record<MoveField | 'categoryId' | 'form', string>
>

const FIELDS = new Set<string>([
  'amount',
  'categoryId',
  'fromCategoryId',
  'toCategoryId',
])

/**
 * Memetakan error API jatah (#15, #16) per field: `amount`
 * (`allocationExceedsFund`, `allocationInsufficient`), `toCategoryId`
 * (`allocationSameCategory`), `categoryId`/`fromCategoryId`/`toCategoryId`
 * (`categoryNotFlexible`). Sisanya (`incomeRequired`, 404) jadi pesan form.
 */
export function mapEnvelopeError(error: unknown): EnvelopeFormErrors {
  if (!(error instanceof ApiError)) return { form: getMessageByCode(null) }

  if (error.isNetworkError()) return { form: NETWORK_ERROR_MESSAGE }

  const result: EnvelopeFormErrors = {}

  for (const item of error.errors) {
    const key =
      item.attr && FIELDS.has(item.attr)
        ? (item.attr as keyof EnvelopeFormErrors)
        : 'form'

    result[key] ??= getMessageByCode(item.code, item.detail ?? undefined)
  }

  return Object.keys(result).length > 0
    ? result
    : { form: getMessageByCode(null) }
}
