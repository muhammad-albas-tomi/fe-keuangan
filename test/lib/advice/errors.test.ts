import { getAdviceErrorMessage } from '#/lib/advice/errors'
import { ApiError, getMessageByCode } from '#/lib/errors/api-error'
import { errorMessages } from '#/lib/errors/map'

function apiError(codes: string[], status: number) {
  return new ApiError(
    {
      type: 'clientError',
      errors: codes.map((code) => ({ attr: null, code, detail: code })),
      timestamp: '2026-12-23T03:00:00.000Z',
    },
    status,
  )
}

describe('getAdviceErrorMessage', () => {
  it('404 notFound memakai pesan katalog', () => {
    expect(getAdviceErrorMessage(apiError(['notFound'], 404))).toBe(
      errorMessages.notFound,
    )
  })

  it('bukan ApiError atau ApiError tanpa item: pesan bawaan', () => {
    expect(getAdviceErrorMessage(new Error('x'))).toBe(getMessageByCode(null))
    expect(getAdviceErrorMessage(apiError([], 500))).toBe(
      getMessageByCode(null),
    )
  })
})
