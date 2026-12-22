import {
  describeSchedule,
  diffRecurring,
  formatFriendlyDate,
  placeErrors,
  toRecurringValues,
  validateRecurringForm,
  visibleFields,
} from '#/routes/(authenticated)/recurring/-components/recurring-values'
import type { RecurringFormValues } from '#/routes/(authenticated)/recurring/-components/recurring-values'

import { makeRule } from '../../lib/recurring/fixtures'

const TODAY = '2026-12-22'

describe('describeSchedule', () => {
  it.each([
    [1, 'Setiap bulan tanggal 1'],
    [28, 'Setiap bulan tanggal 28'],
    [29, 'Setiap bulan tanggal 29 (bulan pendek: hari terakhir)'],
    [31, 'Setiap bulan tanggal 31 (bulan pendek: hari terakhir)'],
  ])('bulanan tanggal %i → %s', (dayOfMonth, text) => {
    expect(
      describeSchedule({ frequency: 'monthly', dayOfWeek: null, dayOfMonth }),
    ).toBe(text)
  })

  it.each([
    [1, 'Setiap Senin'],
    [7, 'Setiap Minggu'],
  ])('mingguan dayOfWeek ISO %i → %s', (dayOfWeek, text) => {
    expect(
      describeSchedule({ frequency: 'weekly', dayOfWeek, dayOfMonth: null }),
    ).toBe(text)
  })
})

describe('formatFriendlyDate', () => {
  it.each([
    ['2026-12-22', 'Hari ini'],
    ['2026-12-23', 'Besok'],
    ['2026-12-31', 'Kamis, 31 Des'],
    ['2027-01-01', 'Jumat, 1 Jan 2027'],
  ])('%s → %s', (date, text) => {
    expect(formatFriendlyDate(date, TODAY)).toBe(text)
  })
})

describe('diffRecurring', () => {
  const weekly = makeRule({
    frequency: 'weekly',
    dayOfWeek: 3,
    dayOfMonth: null,
    startOn: '2026-11-01',
  })

  function edit(change: Partial<RecurringFormValues>) {
    const values = { ...toRecurringValues(weekly, TODAY), ...change }
    const result = validateRecurringForm(values, {
      today: TODAY,
      checkStartOn: true,
    })

    if (!result.ok) throw new Error(JSON.stringify(result.errors))

    return diffRecurring(weekly, result.input)
  }

  it('mingguan ke bulanan mengosongkan dayOfWeek dan membawa tanggal mulai', () => {
    expect(edit({ frequency: 'monthly', dayOfMonth: 31 })).toEqual({
      frequency: 'monthly',
      dayOfWeek: null,
      dayOfMonth: 31,
      startOn: TODAY,
    })
  })

  it('tanpa perubahan jadwal, tanggal mulai tidak dikirim', () => {
    expect(edit({ name: 'Listrik rumah', note: '  ' })).toEqual({
      name: 'Listrik rumah',
    })
  })
})

describe('placeErrors', () => {
  it('error untuk field yang tidak tampil dipindah ke pesan form', () => {
    const values = toRecurringValues(
      makeRule({ type: 'income', categoryId: null }),
      TODAY,
    )

    expect(
      placeErrors(
        { categoryId: 'Kategori tidak dipakai.', amount: 'Terlalu besar.' },
        visibleFields(values, false),
      ),
    ).toEqual({ form: 'Kategori tidak dipakai.', amount: 'Terlalu besar.' })
  })
})
