import { ApiError } from '#/lib/errors/api-error'
import type { ErrorResponse } from '#/types/response'

function makeErrorResponse(
  overrides: Partial<ErrorResponse> = {},
): ErrorResponse {
  return {
    type: 'validation_error',
    errors: [
      {
        attr: 'email',
        detail: 'Format email tidak valid.',
        code: 'INVALID_EMAIL',
      },
      {
        attr: 'password',
        detail: 'Password terlalu pendek.',
        code: null,
      },
      {
        attr: null,
        detail: 'Kredensial tidak valid.',
        code: 'INVALID_CREDENTIAL',
      },
    ],
    timestamp: '2026-10-24T00:00:00.000Z',
    ...overrides,
  }
}

function makeAxiosError(overrides: Record<string, unknown> = {}) {
  return {
    message: 'Request failed',
    code: 'ERR_BAD_REQUEST',
    response: undefined,
    ...overrides,
  } as unknown as Parameters<typeof ApiError.fromAxiosError>[0]
}

describe('ApiError', () => {
  it('membangun pesan dari error pertama dan menyimpan metadata', () => {
    const response = makeErrorResponse()
    const error = new ApiError(response, 400)

    expect(error.name).toBe('ApiError')
    expect(error.message).toBe('Format email tidak valid.')
    expect(error.type).toBe('validation_error')
    expect(error.status).toBe(400)
    expect(error.timestamp).toBe(response.timestamp)
    expect(error.errors).toHaveLength(3)
  })

  it('memakai pesan default bila error array kosong', () => {
    const error = new ApiError(makeErrorResponse({ errors: [] }))

    expect(error.message).toBe('An unknown error occurred')
  })

  describe('fromAxiosError', () => {
    it('mengubah error respons terstruktur menjadi ApiError', () => {
      const response = makeErrorResponse({ type: 'unauthorized' })
      const axiosError = makeAxiosError({
        response: { status: 401, data: response },
      })

      const error = ApiError.fromAxiosError(axiosError)

      expect(error).toBeInstanceOf(ApiError)
      expect(error.status).toBe(401)
      expect(error.type).toBe('unauthorized')
      expect(error.originalError).toBe(axiosError)
    })

    it('fallback ke network_error bila respons tidak terstruktur', () => {
      const axiosError = makeAxiosError({
        response: { status: 500, data: 'bukan objek error' },
      })

      const error = ApiError.fromAxiosError(axiosError)

      expect(error.type).toBe('network_error')
      expect(error.message).toBe('Request failed')
      expect(error.status).toBe(500)
      expect(error.getFirstError()?.code).toBe('ERR_BAD_REQUEST')
    })

    it('memakai pesan default bila message axios kosong', () => {
      const axiosError = makeAxiosError({ message: '', code: undefined })

      const error = ApiError.fromAxiosError(axiosError)

      expect(error.message).toBe('Network request failed')
      expect(error.getFirstError()?.code).toBe('UNKNOWN')
    })
  })

  describe('isErrorResponse', () => {
    it('mengenali struktur ErrorResponse yang valid', () => {
      expect(ApiError.isErrorResponse(makeErrorResponse())).toBe(true)
    })

    it('menolak nilai non-objek dan struktur yang tidak lengkap', () => {
      expect(ApiError.isErrorResponse(null)).toBe(false)
      expect(ApiError.isErrorResponse('teks')).toBe(false)
      expect(ApiError.isErrorResponse({})).toBe(false)
      expect(
        ApiError.isErrorResponse({ type: 1, errors: [], timestamp: 'x' }),
      ).toBe(false)
      expect(
        ApiError.isErrorResponse({
          type: 'x',
          errors: 'bukan array',
          timestamp: 'x',
        }),
      ).toBe(false)
      expect(
        ApiError.isErrorResponse({ type: 'x', errors: [], timestamp: 1 }),
      ).toBe(false)
    })
  })

  it('getErrorsByField memfilter berdasarkan attr', () => {
    const error = new ApiError(makeErrorResponse())

    expect(error.getErrorsByField('email')).toHaveLength(1)
    expect(error.getErrorsByField('tidak-ada')).toHaveLength(0)
  })

  it('getErrorCodes dan hasErrorCode mengabaikan kode null', () => {
    const error = new ApiError(makeErrorResponse())

    expect(error.getErrorCodes()).toEqual([
      'INVALID_EMAIL',
      'INVALID_CREDENTIAL',
    ])
    expect(error.hasErrorCode('INVALID_CREDENTIAL')).toBe(true)
    expect(error.hasErrorCode('TIDAK_ADA')).toBe(false)
  })

  it('getFieldErrors mengelompokkan detail per field', () => {
    const error = new ApiError(
      makeErrorResponse({
        errors: [
          { attr: 'email', detail: 'Salah satu.', code: null },
          { attr: 'email', detail: 'Salah dua.', code: null },
          { attr: null, detail: 'Umum.', code: null },
          { attr: 'password', detail: null, code: null },
        ],
      }),
    )

    expect(error.getFieldErrors()).toEqual({
      email: ['Salah satu.', 'Salah dua.'],
    })
  })

  it('getAllDetails menggabungkan detail dengan separator', () => {
    const error = new ApiError(makeErrorResponse())

    expect(error.getAllDetails()).toBe(
      'Format email tidak valid.. Password terlalu pendek.. Kredensial tidak valid.',
    )
    expect(error.getAllDetails(' | ')).toBe(
      'Format email tidak valid. | Password terlalu pendek. | Kredensial tidak valid.',
    )
  })

  it('getFirstError mengembalikan null bila tidak ada error', () => {
    const error = new ApiError(makeErrorResponse({ errors: [] }))

    expect(error.getFirstError()).toBeNull()
  })

  it('tipe error terklasifikasi', () => {
    const validation = new ApiError(
      makeErrorResponse({ type: 'validation_error' }),
    )
    const auth = new ApiError(makeErrorResponse({ type: 'unauthorized' }), 401)
    const server = new ApiError(makeErrorResponse({ type: 'internal' }), 502)
    const network = new ApiError(makeErrorResponse({ type: 'network_error' }))

    expect(validation.isValidationError()).toBe(true)
    expect(auth.isAuthenticationError()).toBe(true)
    expect(server.isServerError()).toBe(true)
    expect(network.isNetworkError()).toBe(true)
    expect(new ApiError(makeErrorResponse()).isServerError()).toBe(false)
    expect(new ApiError(makeErrorResponse()).isAuthenticationError()).toBe(
      false,
    )
  })

  it('getLocalizedMessages memakai map kode dan fallback detail', () => {
    const error = new ApiError(
      makeErrorResponse({
        errors: [
          { attr: null, detail: null, code: 'INVALID_CREDENTIAL' },
          { attr: null, detail: 'Detail mentah.', code: 'KODE_ASING' },
          { attr: null, detail: null, code: null },
        ],
      }),
    )

    expect(error.getLocalizedMessages('fallback')).toEqual([
      'Kredensial tidak valid.',
      'Detail mentah.',
      'fallback',
    ])
    expect(error.getFirstLocalizedMessage('fallback')).toBe(
      'Kredensial tidak valid.',
    )
    expect(error.getAllLocalizedMessages(' | ', 'fallback')).toBe(
      'Kredensial tidak valid. | Detail mentah. | fallback',
    )
  })

  it('getFirstLocalizedMessage jatuh ke fallback bila kosong', () => {
    const error = new ApiError(makeErrorResponse({ errors: [] }))

    expect(error.getFirstLocalizedMessage('kosong')).toBe('kosong')
  })
})
