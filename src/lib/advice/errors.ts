import { NETWORK_ERROR_MESSAGE } from '#/lib/auth'
import { ApiError, getMessageByCode } from '#/lib/errors/api-error'

/**
 * Pesan tunggal untuk kegagalan umpan balik di kartu saran: koneksi, 404
 * (saran bukan milik pengguna / sudah tidak ada), atau validasi.
 */
export function getAdviceErrorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return getMessageByCode(null)
  if (error.isNetworkError()) return NETWORK_ERROR_MESSAGE

  return error.getFirstLocalizedMessage(getMessageByCode(null))
}
