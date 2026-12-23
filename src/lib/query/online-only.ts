import { AxiosError } from 'axios'

import { ApiError } from '#/lib/errors/api-error'

/**
 * Pembungkus fungsi kueri/mutasi yang hanya online (A-S3-4, A-S4-4): saat
 * peramban offline, panggilan ditolak sebagai error jaringan tanpa request,
 * sehingga pemetaan error memberi pesan koneksi yang sama dengan kegagalan
 * jaringan sungguhan.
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
