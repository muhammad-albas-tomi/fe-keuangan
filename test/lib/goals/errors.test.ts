import { NETWORK_ERROR_MESSAGE } from '#/lib/auth'
import { ApiError } from '#/lib/errors/api-error'
import { errorMessages } from '#/lib/errors/map'
import { mapGoalError } from '#/lib/goals/errors'

function apiError(
  errors: Array<{
    attr: string | null
    code: string
    detail?: string
    meta?: Record<string, number | string>
  }>,
  status = 400,
) {
  return new ApiError(
    {
      type: status === 409 ? 'conflictError' : 'validationError',
      errors: errors.map(({ attr, code, detail = code, meta }) => ({
        attr,
        code,
        detail,
        ...(meta === undefined ? {} : { meta }),
      })),
      timestamp: '2026-12-21T03:00:00.000Z',
    },
    status,
  )
}

describe('mapGoalError', () => {
  it('goalUnrealistic menempel ke targetAmount, deadlineInPast ke deadline', () => {
    const errors = mapGoalError(
      apiError([
        { attr: 'targetAmount', code: 'goalUnrealistic' },
        { attr: 'deadline', code: 'deadlineInPast' },
      ]),
    )

    expect(Object.keys(errors).sort()).toEqual(['deadline', 'targetAmount'])
  })

  it('goalUnrealistic dengan meta.maxRealistic: angka dari meta, bukan dari detail', () => {
    const { targetAmount } = mapGoalError(
      apiError([
        {
          attr: 'targetAmount',
          code: 'goalUnrealistic',
          detail: 'Maksimal 9999999 per bulan.',
          meta: { maxRealistic: 5_000_000 },
        },
      ]),
    )

    expect(targetAmount).toMatch(
      /^Target terlalu besar .*Maksimal Rp\s5\.000\.000 per bulan\.$/,
    )
    expect(targetAmount).not.toContain('9999999')
  })

  it('goalUnrealistic tanpa meta: pesan katalog apa adanya', () => {
    expect(
      mapGoalError(
        apiError([
          {
            attr: 'targetAmount',
            code: 'goalUnrealistic',
            detail: 'Maksimal 9999999 per bulan.',
          },
        ]),
      ),
    ).toEqual({ targetAmount: errorMessages.goalUnrealistic })
  })

  it('goalLimitReached (409, tanpa attr) jadi pesan form', () => {
    expect(
      mapGoalError(apiError([{ attr: null, code: 'goalLimitReached' }], 409)),
    ).toEqual({ form: expect.any(String) })
  })

  it('jaringan, non-ApiError, dan error kosong', () => {
    const network = new ApiError({
      type: 'network_error',
      errors: [{ code: 'ERR_NETWORK', detail: 'x', attr: null }],
      timestamp: '2026-12-21T03:00:00.000Z',
    })

    expect(mapGoalError(network)).toEqual({ form: NETWORK_ERROR_MESSAGE })
    expect(mapGoalError(new Error('bug'))).toEqual({
      form: expect.any(String),
    })
    expect(mapGoalError(apiError([]))).toEqual({ form: expect.any(String) })
  })
})
