import type { ErrorMeta } from '#/types/response'
import { formatRupiah } from '#/utils/rupiah'

// Katalog kode error §2.5 sprint1-breakdown, §3.7 sprint2-breakdown, §8
// kontrak sprint3, dan §11 kontrak sprint4, plus kode constraint
// class-validator (§2.1, §2.4) yang dikirim BE sebagai `code` error validasi.
export const errorMessages = {
  invalidCredentials: 'Email/username atau kata sandi salah.',
  emailTaken: 'Email sudah terdaftar.',
  usernameTaken: 'Username sudah dipakai.',
  refreshTokenInvalid: 'Sesi berakhir. Silakan masuk lagi.',
  refreshTokenReused: 'Sesi dihentikan demi keamanan akun. Silakan masuk lagi.',
  originNotAllowed: 'Permintaan ditolak karena asal aplikasi tidak dikenali.',
  reauthFailed: 'Kata sandi salah.',
  notAuthenticated: 'Silakan masuk terlebih dahulu.',
  tokenInvalid: 'Sesi tidak valid. Silakan masuk lagi.',
  tooManyRequests: 'Terlalu banyak percobaan. Tunggu sebentar lalu coba lagi.',
  notFound: 'Data tidak ditemukan.',
  accountNameTaken: 'Nama akun/dompet sudah dipakai.',
  categoryNameTaken: 'Nama kategori sudah dipakai.',
  whitelistValidation: 'Ada isian yang tidak dikenali.',
  // Sprint 2, umum (§3.7).
  accountHasTransactions:
    'Akun tidak bisa dihapus karena sudah punya transaksi. Arsipkan saja akun ini.',
  budgetNotFound: 'Anggaran periode ini belum dibuat.',
  incomeRequired: 'Isi pemasukan bulanan dulu.',
  allocationExceedsFund:
    'Jatah melebihi dana fleksibel. Kurangi jumlahnya atau lepas jatah lain.',
  allocationInsufficient: 'Jatah kategori asal tidak cukup untuk dipindahkan.',
  allocationSameCategory: 'Pilih dua kategori yang berbeda.',
  categoryNotFlexible: 'Jatah hanya untuk kategori fleksibel.',
  fixedItemCategoryInvalid: 'Kategori tagihan harus bertipe tetap.',
  goalLimitReached:
    'Target aktif sudah 3. Arsipkan atau hapus satu target dulu.',
  goalUnrealistic:
    'Target terlalu besar untuk pemasukan dan tagihan saat ini. Perkecil nominal atau perpanjang tenggat.',
  deadlineInPast: 'Tenggat tidak boleh sebelum hari ini.',
  savedAmountNotAllowed: 'Target batas belanja tidak punya jumlah tertabung.',
  cursorInvalid: 'Penanda sinkron tidak valid. Muat ulang data.',
  // Sprint 2, per operasi sinkron (§3.7).
  idConflict: 'ID transaksi sudah dipakai.',
  accountNotFound: 'Akun tidak ditemukan.',
  categoryNotFound: 'Kategori tidak ditemukan.',
  categoryRequired: 'Pilih kategori untuk pengeluaran.',
  categoryNotAllowed: 'Jenis transaksi ini tidak memakai kategori.',
  transferInvalid: 'Transfer butuh dua akun yang berbeda.',
  adjustmentInvalid: 'Penyesuaian saldo tidak valid.',
  occurredOnInFuture: 'Tanggal transaksi tidak boleh di masa depan.',
  // Sprint 3 (§8).
  dateInFuture: 'Tanggal tidak boleh di masa depan.',
  snapshotNotFound: 'Belum ada catatan batas harian untuk tanggal ini.',
  startOnInPast: 'Tanggal mulai tidak boleh sebelum hari ini.',
  scheduleFieldInvalid:
    'Jadwal tidak sesuai. Mingguan butuh hari, bulanan butuh tanggal.',
  recurringLimitReached: 'Transaksi berulang sudah 50. Hapus satu aturan dulu.',
  recurringTypeImmutable:
    'Jenis transaksi berulang tidak bisa diubah. Hapus lalu buat aturan baru.',
  accountHasRecurringRules:
    'Akun tidak bisa dihapus karena dipakai transaksi berulang. Ubah atau hapus aturannya dulu.',
  // Sprint 3, per operasi sinkron (§8).
  sourceNotAllowed: 'Transaksi berulang hanya dibuat otomatis oleh aplikasi.',
  sourceImmutable: 'Asal transaksi tidak bisa diubah.',
  // Sprint 4 (§11).
  pushEndpointNotAllowed:
    'Layanan notifikasi peramban ini tidak didukung. Coba peramban lain.',
  pushNotConfigured: 'Notifikasi belum tersedia. Coba lagi nanti.',
  noPushSubscription:
    'Belum ada perangkat yang mengaktifkan notifikasi. Aktifkan notifikasi dulu.',
  // Validasi `keys` langganan push (BE-2): data dari peramban tidak lengkap.
  isPushKeys:
    'Peramban memberi data notifikasi yang tidak lengkap. Coba aktifkan lagi, atau pakai peramban lain.',
  dateRangeInvalid:
    'Rentang tanggal tidak valid. Tanggal akhir tidak boleh sebelum tanggal awal, maksimal 366 hari.',
  exportTooLarge:
    'Data terlalu banyak untuk diekspor. Perkecil rentang tanggal.',
  isNotEmpty: 'Wajib diisi.',
  isString: 'Harus berupa teks.',
  isEmail: 'Format email tidak valid.',
  isLength: 'Panjang isian tidak sesuai.',
  minLength: 'Isian terlalu pendek.',
  maxLength: 'Isian terlalu panjang.',
  matches: 'Format isian tidak valid.',
  isInt: 'Harus berupa bilangan bulat.',
  min: 'Nilai terlalu kecil.',
  max: 'Nilai terlalu besar.',
  isIn: 'Pilihan tidak valid.',
  isBoolean: 'Harus bernilai ya atau tidak.',
  isTimeZone: 'Zona waktu tidak valid.',
  isDateString: 'Tanggal tidak valid.',
  isISO8601: 'Format waktu tidak valid.',
  isUUID: 'ID tidak valid.',
  isArray: 'Harus berupa daftar.',
  arrayMinSize: 'Daftar terlalu pendek.',
  arrayMaxSize: 'Daftar terlalu panjang.',
} satisfies Record<string, string>

export type ErrorCode = keyof typeof errorMessages

const DEFAULT_FALLBACK = 'Terjadi kesalahan. Silakan coba lagi.'

export function isErrorCode(code: unknown): code is ErrorCode {
  return typeof code === 'string' && Object.hasOwn(errorMessages, code)
}

export function getMessageByCode(
  code: unknown,
  fallback: string = DEFAULT_FALLBACK,
): string {
  return isErrorCode(code) ? errorMessages[code] : fallback
}

/**
 * Pesan untuk satu item error API. Angka dari `meta` dilampirkan bila ada
 * (kontrak sprint2-selisih §1); teks `detail` tidak pernah di-parse.
 */
export function getErrorItemMessage(
  item: { code: unknown; meta?: ErrorMeta },
  fallback: string = DEFAULT_FALLBACK,
): string {
  const message = getMessageByCode(item.code, fallback)
  const maxRealistic = item.meta?.maxRealistic

  if (item.code === 'goalUnrealistic' && typeof maxRealistic === 'number') {
    return `${message} Maksimal ${formatRupiah(maxRealistic)} per bulan.`
  }

  return message
}
