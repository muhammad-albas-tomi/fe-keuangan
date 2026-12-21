import { AxiosError } from 'axios'

import { NETWORK_ERROR_MESSAGE } from '#/lib/auth'
import { mapCategoryError } from '#/lib/categories/errors'
import { ApiError } from '#/lib/errors/api-error'

function apiError(
  errors: Array<{
    attr: string | null
    code: string | null
    detail: string | null
  }>,
  status = 400,
) {
  return new ApiError(
    { type: 'validationError', errors, timestamp: '2026-12-21T03:00:00.000Z' },
    status,
  )
}

describe('mapCategoryError', () => {
  it('categoryNameTaken menjadi pesan di field nama walau tanpa attr', () => {
    expect(
      mapCategoryError(
        apiError([{ attr: null, code: 'categoryNameTaken', detail: 'x' }], 409),
      ),
    ).toEqual({ name: 'Nama kategori sudah dipakai.' })
  })

  it('error validasi dipetakan per field memakai katalog kode', () => {
    expect(
      mapCategoryError(
        apiError([
          {
            attr: 'monthlyLimit',
            code: 'min',
            detail: 'must not be less than 1',
          },
          { attr: 'name', code: 'isNotEmpty', detail: 'kosong' },
        ]),
      ),
    ).toEqual({ monthlyLimit: 'Nilai terlalu kecil.', name: 'Wajib diisi.' })
  })

  it('kode tak dikenal memakai detail; attr tak dikenal menjadi pesan form', () => {
    expect(
      mapCategoryError(
        apiError([{ attr: 'kind', code: 'aneh', detail: 'Jenis salah' }]),
      ),
    ).toEqual({ form: 'Jenis salah' })
  })

  it('kegagalan jaringan memakai pesan jaringan standar', () => {
    const network = ApiError.fromAxiosError(
      new AxiosError('Network Error', AxiosError.ERR_NETWORK),
    )

    expect(mapCategoryError(network)).toEqual({ form: NETWORK_ERROR_MESSAGE })
  })

  it('error non-API dan respons tanpa detail memakai pesan umum', () => {
    const generic = 'Terjadi kesalahan. Silakan coba lagi.'

    expect(mapCategoryError(new Error('boom'))).toEqual({ form: generic })
    expect(mapCategoryError(apiError([]))).toEqual({ form: generic })
  })
})
