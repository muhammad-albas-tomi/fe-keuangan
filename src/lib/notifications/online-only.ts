import { AxiosError } from 'axios'

import { ApiError } from '#/lib/errors/api-error'

/**
 * Data S4 (saran, notifikasi, laporan, ekspor) hanya online (A-S4-4): saat
 * peramban offline, fungsi ditolak sebagai error jaringan tanpa request,
 * sehingga pemetaan error memberi pesan koneksi yang sama dengan kegagalan
 * jaringan sungguhan. Salinan `onlineOnly` di `#/lib/recurring/queries`
 * (tidak diekspor di sana).
 */
export function onlineOnly<TVariables, TData>(
  fn: (variables: TVariables) => Promise<TData>,
) {
  return (variables: TVariables) => {
    if (!navigator.onLine) {
      return Promise.reject(
        ApiError.fromAxiosError(
          new AxiosError('Network Error', AxiosError.ERR_NETWORK),
        ),
      )
    }

    return fn(variables)
  }
}
