import {
  formatPeriodLabel,
  formatShare,
  periodOptionLabel,
} from '#/routes/(authenticated)/reports/-components/report-values'

describe('reports/report-values', () => {
  it.each([
    ['2026-12-01', '2026-12-31', 'Desember 2026'],
    ['2028-02-01', '2028-02-29', 'Februari 2028'],
    ['2026-11-25', '2026-12-24', '25 Nov – 24 Des 2026'],
    ['2026-12-25', '2027-01-24', '25 Des 2026 – 24 Jan 2027'],
    // Awal bulan tetapi belum sampai akhir bulan: bukan satu bulan penuh.
    ['2027-02-01', '2027-02-27', '1 Feb – 27 Feb 2027'],
  ])('%s s/d %s → %s', (periodStart, periodEnd, label) => {
    expect(formatPeriodLabel({ periodStart, periodEnd })).toBe(label)
  })

  it('periode berjalan ditandai kata "Berjalan"', () => {
    const period = { periodStart: '2026-12-01', periodEnd: '2026-12-31' }

    expect(periodOptionLabel({ ...period, isComplete: false })).toBe(
      'Desember 2026 · Berjalan',
    )
    expect(periodOptionLabel({ ...period, isComplete: true })).toBe(
      'Desember 2026',
    )
  })

  it.each([
    [0, 1000, '0%'],
    [500, 0, '0%'],
    [1, 1000, '<1%'],
    [345, 1000, '35%'],
    [1000, 1000, '100%'],
  ])('bagian %i dari %i → %s', (amount, total, share) => {
    expect(formatShare(amount, total)).toBe(share)
  })
})
