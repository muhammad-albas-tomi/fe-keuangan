// Katalog kode error §2.5 sprint1-breakdown, plus kode constraint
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
