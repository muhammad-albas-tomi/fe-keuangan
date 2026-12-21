import { NETWORK_ERROR_MESSAGE } from '#/lib/auth'
import { mapBudgetError } from '#/lib/budgets/errors'
import { ApiError } from '#/lib/errors/api-error'

function apiError(
  errors: Array<{ attr: string | null; code: string; detail?: string }>,
) {
  return new ApiError(
    {
      type: 'validationError',
      errors: errors.map(({ attr, code, detail = code }) => ({
        attr,
        code,
        detail,
      })),
      timestamp: '2026-12-21T03:00:00.000Z',
    },
    400,
  )
}

describe('mapBudgetError', () => {
  it('attr berindeks dipetakan ke butir dan field yang tepat', () => {
    const errors = mapBudgetError(
      apiError([
        { attr: 'fixedItems[2].amount', code: 'min' },
        { attr: 'fixedItems[2].name', code: 'isNotEmpty' },
        { attr: 'fixedItems[10].categoryId', code: 'fixedItemCategoryInvalid' },
        { attr: 'fixedItems[1].dueDay', code: 'max' },
      ]),
    )

    expect(Object.keys(errors.fixedItems ?? {})).toEqual(['1', '2', '10'])
    expect(errors.fixedItems?.[2]).toEqual({
      amount: 'Nilai terlalu kecil.',
      name: expect.any(String),
    })
    expect(errors.fixedItems?.[10]?.categoryId).toEqual(expect.any(String))
    expect(errors.fixedItems?.[1]?.dueDay).toBe('Nilai terlalu besar.')
  })

  it('fixedItems tanpa indeks = total daftar; income per field', () => {
    expect(
      mapBudgetError(
        apiError([
          { attr: 'fixedItems', code: 'max' },
          { attr: 'income', code: 'isInt' },
        ]),
      ),
    ).toEqual({
      fixedItemsTotal: 'Nilai terlalu besar.',
      income: 'Harus berupa bilangan bulat.',
    })
  })

  it('attr tak dikenal (mis. field butir yang tidak ada) jadi pesan form', () => {
    expect(
      mapBudgetError(
        apiError([
          { attr: 'fixedItems[0].foo', code: 'whitelistValidation' },
          { attr: null, code: 'incomeRequired' },
        ]),
      ),
    ).toEqual({ form: expect.any(String) })
  })

  it('jaringan dan non-ApiError', () => {
    const network = new ApiError({
      type: 'network_error',
      errors: [{ code: 'ERR_NETWORK', detail: 'x', attr: null }],
      timestamp: '2026-12-21T03:00:00.000Z',
    })

    expect(mapBudgetError(network)).toEqual({ form: NETWORK_ERROR_MESSAGE })
    expect(mapBudgetError(new Error('bug'))).toEqual({
      form: expect.any(String),
    })
  })

  it('error tanpa isi menghasilkan pesan umum', () => {
    expect(mapBudgetError(apiError([]))).toEqual({ form: expect.any(String) })
  })
})
