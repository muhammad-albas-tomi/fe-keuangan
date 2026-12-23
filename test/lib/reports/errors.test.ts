import { NETWORK_ERROR_MESSAGE } from '#/lib/auth'
import { ApiError, getMessageByCode } from '#/lib/errors/api-error'
import { errorMessages } from '#/lib/errors/map'
import { mapExportError } from '#/lib/reports/errors'

function apiError(errors: Array<{ attr: string | null; code: string }>) {
  return new ApiError(
    {
      type: 'validationError',
      errors: errors.map(({ attr, code }) => ({ attr, code, detail: code })),
      timestamp: '2026-12-23T03:00:00.000Z',
    },
    400,
  )
}

describe('mapExportError', () => {
  it('dateRangeInvalid (attr to) dan validasi from ke field rentang', () => {
    expect(
      mapExportError(
        apiError([
          { attr: 'to', code: 'dateRangeInvalid' },
          { attr: 'from', code: 'isDateString' },
          { attr: 'to', code: 'isDateString' },
        ]),
      ),
    ).toEqual({
      to: errorMessages.dateRangeInvalid,
      from: errorMessages.isDateString,
    })
  })

  it('exportTooLarge tanpa attr jadi pesan form', () => {
    expect(
      mapExportError(apiError([{ attr: null, code: 'exportTooLarge' }])),
    ).toEqual({ form: errorMessages.exportTooLarge })
  })

  it('jaringan, bukan ApiError, dan ApiError tanpa item', () => {
    expect(
      mapExportError(
        new ApiError({
          type: 'network_error',
          errors: [{ attr: null, code: 'ERR_NETWORK', detail: 'x' }],
          timestamp: '2026-12-23T03:00:00.000Z',
        }),
      ),
    ).toEqual({ form: NETWORK_ERROR_MESSAGE })
    expect(mapExportError(new Error('x'))).toEqual({
      form: getMessageByCode(null),
    })
    expect(mapExportError(apiError([]))).toEqual({
      form: getMessageByCode(null),
    })
  })
})
