import { NETWORK_ERROR_MESSAGE } from '#/lib/auth'
import { ApiError } from '#/lib/errors/api-error'
import { errorMessages } from '#/lib/errors/map'
import { mapRecurringError } from '#/lib/recurring/errors'

function apiError(
  errors: Array<{ attr: string | null; code: string }>,
  status = 400,
) {
  return new ApiError(
    {
      type: status === 400 ? 'validationError' : 'clientError',
      errors: errors.map(({ attr, code }) => ({ attr, code, detail: code })),
      timestamp: '2026-12-22T03:00:00.000Z',
    },
    status,
  )
}

describe('mapRecurringError', () => {
  it('kode bisnis menempel ke field sesuai attr, pesan dari katalog', () => {
    expect(
      mapRecurringError(
        apiError([
          { attr: 'dayOfWeek', code: 'scheduleFieldInvalid' },
          { attr: 'startOn', code: 'startOnInPast' },
          { attr: 'categoryId', code: 'categoryRequired' },
          { attr: 'type', code: 'recurringTypeImmutable' },
          { attr: 'accountId', code: 'accountNotFound' },
        ]),
      ),
    ).toEqual({
      dayOfWeek: errorMessages.scheduleFieldInvalid,
      startOn: errorMessages.startOnInPast,
      categoryId: errorMessages.categoryRequired,
      type: errorMessages.recurringTypeImmutable,
      accountId: errorMessages.accountNotFound,
    })
  })

  it('pesan pertama per field dipertahankan', () => {
    expect(
      mapRecurringError(
        apiError([
          { attr: 'name', code: 'isNotEmpty' },
          { attr: 'name', code: 'maxLength' },
        ]),
      ),
    ).toEqual({ name: errorMessages.isNotEmpty })
  })

  it('tanpa attr atau attr di luar form (409 batas, paused) jadi pesan form', () => {
    expect(
      mapRecurringError(
        apiError([{ attr: null, code: 'recurringLimitReached' }], 409),
      ),
    ).toEqual({ form: errorMessages.recurringLimitReached })
    expect(
      mapRecurringError(apiError([{ attr: 'paused', code: 'isBoolean' }])),
    ).toEqual({ form: errorMessages.isBoolean })
  })

  it('kode tak dikenal memakai detail dari server', () => {
    expect(
      mapRecurringError(apiError([{ attr: 'amount', code: 'kodeBaru' }])),
    ).toEqual({ amount: 'kodeBaru' })
  })

  it('jaringan, non-ApiError, dan error kosong', () => {
    const network = new ApiError({
      type: 'network_error',
      errors: [{ code: 'ERR_NETWORK', detail: 'x', attr: null }],
      timestamp: '2026-12-22T03:00:00.000Z',
    })

    expect(mapRecurringError(network)).toEqual({ form: NETWORK_ERROR_MESSAGE })
    expect(mapRecurringError(new Error('bug'))).toEqual({
      form: expect.any(String),
    })
    expect(mapRecurringError(apiError([]))).toEqual({
      form: expect.any(String),
    })
  })
})
