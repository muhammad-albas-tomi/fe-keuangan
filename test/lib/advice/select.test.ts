import { selectTodayAdvice } from '#/lib/advice/select'
import type { AdviceDto } from '#/types/api/advice'

function makeAdvice(overrides: Partial<AdviceDto>): AdviceDto {
  return {
    id: 'adv',
    ruleCode: 'R05',
    message: 'Amplop Makan sudah habis.',
    amount: 1_000_000,
    shownOn: '2026-12-23',
    feedback: null,
    ...overrides,
  }
}

describe('selectTodayAdvice', () => {
  it('hanya saran hari ini, urutan server dipertahankan, paling banyak dua', () => {
    const advice = [
      makeAdvice({ id: 'a', shownOn: '2026-12-23' }),
      makeAdvice({ id: 'kemarin', shownOn: '2026-12-22' }),
      makeAdvice({ id: 'b', shownOn: '2026-12-23' }),
      makeAdvice({ id: 'c', shownOn: '2026-12-23' }),
    ]

    expect(
      selectTodayAdvice(advice, '2026-12-23').map((item) => item.id),
    ).toEqual(['a', 'b'])
  })

  it('semua saran dari hari lain: kosong', () => {
    expect(
      selectTodayAdvice([makeAdvice({ shownOn: '2026-12-22' })], '2026-12-23'),
    ).toEqual([])
  })
})
