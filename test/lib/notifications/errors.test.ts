import { ApiError, getMessageByCode } from '#/lib/errors/api-error'
import { errorMessages } from '#/lib/errors/map'
import { mapNotificationError } from '#/lib/notifications/errors'

function apiError(
  errors: Array<{ attr: string | null; code: string }>,
  status = 400,
) {
  return new ApiError(
    {
      type: status === 400 ? 'validationError' : 'clientError',
      errors: errors.map(({ attr, code }) => ({ attr, code, detail: code })),
      timestamp: '2026-12-23T03:00:00.000Z',
    },
    status,
  )
}

describe('mapNotificationError', () => {
  it('validasi field pengaturan menempel ke field; pesan pertama dipertahankan', () => {
    expect(
      mapNotificationError(
        apiError([
          { attr: 'summaryHour', code: 'isInt' },
          { attr: 'summaryHour', code: 'max' },
          { attr: 'limit80', code: 'isBoolean' },
        ]),
      ),
    ).toEqual({
      summaryHour: errorMessages.isInt,
      limit80: errorMessages.isBoolean,
    })
  })

  it('pushEndpointNotAllowed (attr endpoint) dan pushNotConfigured jadi pesan form', () => {
    expect(
      mapNotificationError(
        apiError([{ attr: 'endpoint', code: 'pushEndpointNotAllowed' }]),
      ),
    ).toEqual({ form: errorMessages.pushEndpointNotAllowed })
    expect(
      mapNotificationError(
        apiError([{ attr: null, code: 'pushNotConfigured' }], 503),
      ),
    ).toEqual({ form: errorMessages.pushNotConfigured })
  })

  it('bukan ApiError atau tanpa item: pesan bawaan', () => {
    expect(mapNotificationError(new Error('x'))).toEqual({
      form: getMessageByCode(null),
    })
    expect(mapNotificationError(apiError([], 500))).toEqual({
      form: getMessageByCode(null),
    })
  })
})
