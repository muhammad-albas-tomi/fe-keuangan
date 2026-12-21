export const errorCodeToMessage = new Map<string, string>([
  ['USER_NOT_FOUND', 'Pengguna tidak ditemukan.'],
  ['USER_INACTIVE', 'Pengguna tidak aktif. Silakan hubungi administrator.'],
  [
    'USER_DEACTIVATED',
    'Akun pengguna telah dinonaktifkan. Silakan hubungi administrator.',
  ],
  ['INVALID_CREDENTIAL', 'Kredensial tidak valid.'],
  ['INVALID_CREDENTIALS_USERNAME', 'Username tidak ditemukan.'],
  ['INVALID_CREDENTIALS_PASSWORD', 'Password tidak valid.'],
  [
    'INVALID_REFRESH_TOKEN',
    'Refresh token tidak valid atau sudah kedaluwarsa.',
  ],
  ['TOKEN_NOT_FOUND', 'Token tidak ditemukan.'],
  ['TOKEN_INVALIDATED', 'Token akses sudah tidak berlaku.'],
  ['EXPIRED_CREDENTIAL', 'Kredensial sudah kedaluwarsa.'],
  [
    'INVALID_OR_EXPIRED_TOKEN',
    'Token verifikasi tidak valid atau sudah kedaluwarsa. Silakan minta link reset baru.',
  ],
  ['INSUFFICIENT_PERMISSIONS', 'Anda tidak memiliki hak akses yang cukup.'],
  ['USERNAME_EXISTS', 'Username sudah ada digunakan sebelumnya.'],
  ['notFound', 'Data tidak ditemukan.'],
])

const DEFAULT_FALLBACK = 'Terjadi kesalahan. Silakan coba lagi.'

export function getMessageByCode(
  code: unknown,
  fallback: string = DEFAULT_FALLBACK,
): string {
  if (!code || typeof code !== 'string' || code.trim() === '') {
    return fallback
  }

  return errorCodeToMessage.get(code) ?? fallback
}
