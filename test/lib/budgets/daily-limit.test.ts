import {
  computeDailyLimitView,
  previewOnboarding,
  resolveBudgetPeriod,
} from '#/lib/budgets/daily-limit'

import { makeGoal } from '../goals/fixtures'
import { makeBudget } from './fixtures'

const NO_SPENDING = { spentBeforeToday: 0, spentToday: 0 }

describe('lib/budgets/daily-limit', () => {
  describe('computeDailyLimitView (periode berjalan)', () => {
    it('contoh PRD hari pertama: F 3.500.000 / 30 hari = 116.666', () => {
      const view = computeDailyLimitView({
        budget: makeBudget(),
        primaryGoal: makeGoal(),
        today: '2026-11-01',
        periodStartDay: 1,
        spending: NO_SPENDING,
      })

      expect(view).toEqual({
        limit: 116_666,
        remainingToday: 116_666,
        remainingPeriod: 3_500_000,
        status: 'green',
        initialPlan: 116_666,
        daysLeft: 30,
        projected: false,
      })
    })

    it('contoh PRD hari ke-11: sisa 2.100.000 / 20 hari = 105.000', () => {
      const view = computeDailyLimitView({
        budget: makeBudget(),
        primaryGoal: makeGoal(),
        today: '2026-11-11',
        periodStartDay: 1,
        spending: { spentBeforeToday: 1_400_000, spentToday: 0 },
      })

      expect(view).toMatchObject({
        limit: 105_000,
        remainingPeriod: 2_100_000,
        initialPlan: 116_666,
        daysLeft: 20,
        projected: false,
      })
    })

    it('F dari server dipakai apa adanya, bukan dihitung ulang dari target', () => {
      const view = computeDailyLimitView({
        budget: makeBudget(),
        // Target yang akan memberi F = 1.000.000 bila dihitung ulang.
        primaryGoal: makeGoal({
          type: 'spending_cap',
          targetAmount: 1_000_000,
          deadline: null,
        }),
        today: '2026-11-01',
        periodStartDay: 1,
        spending: NO_SPENDING,
      })

      expect(view?.limit).toBe(116_666)
    })

    it('belum ada anggaran atau penghasilan: null (F02-4)', () => {
      const base = {
        primaryGoal: null,
        today: '2026-11-01',
        periodStartDay: 1,
        spending: NO_SPENDING,
      }

      expect(computeDailyLimitView({ ...base, budget: null })).toBeNull()
      expect(
        computeDailyLimitView({
          ...base,
          budget: makeBudget({ income: null, flexibleFund: null }),
        }),
      ).toBeNull()
    })
  })

  describe('computeDailyLimitView (proyeksi periode baru, F02-5)', () => {
    const projectedInput = {
      budget: makeBudget(),
      today: '2026-12-01',
      periodStartDay: 1,
      spending: NO_SPENDING,
    }

    it('target tabungan: S dihitung ulang dari sisa kebutuhan hari ini', () => {
      // Des–Feb = 3 periode: S = ceil(3.000.000 / 3) = 1.000.000, F = 4.000.000.
      const view = computeDailyLimitView({
        ...projectedInput,
        primaryGoal: makeGoal({ savedAmount: 0 }),
      })

      expect(view).toMatchObject({
        limit: 129_032,
        initialPlan: 129_032,
        daysLeft: 31,
        projected: true,
      })
    })

    it('tabungan yang sudah terkumpul mengurangi S periode baru', () => {
      // Sisa 1.500.000 / 3 periode = 500.000 → F = 4.500.000.
      const view = computeDailyLimitView({
        ...projectedInput,
        primaryGoal: makeGoal({ savedAmount: 1_500_000 }),
      })

      expect(view?.limit).toBe(145_161)
    })

    it('batas pengeluaran: F = min(cap, P − T)', () => {
      const view = computeDailyLimitView({
        ...projectedInput,
        primaryGoal: makeGoal({
          type: 'spending_cap',
          targetAmount: 2_000_000,
          savedAmount: 0,
          deadline: null,
        }),
      })

      expect(view?.limit).toBe(64_516)
    })

    it('tanpa target: F = P − T', () => {
      const view = computeDailyLimitView({
        ...projectedInput,
        primaryGoal: null,
      })

      expect(view?.limit).toBe(161_290)
    })

    it('target tabungan ditolak (S > P − T): F negatif, batas 0, merah', () => {
      const view = computeDailyLimitView({
        ...projectedInput,
        budget: makeBudget({ income: 3_500_000 }),
        primaryGoal: makeGoal({ targetAmount: 3_000_000 }),
      })

      expect(view).toMatchObject({ limit: 0, status: 'red', initialPlan: 0 })
    })

    it('pengguna lama absen: periode dari hari ini, bukan periodAfter', () => {
      const view = computeDailyLimitView({
        ...projectedInput,
        today: '2027-02-10',
        primaryGoal: null,
      })

      // Feb 2027: 28 hari, sisa 19 (10–28).
      expect(view).toMatchObject({
        limit: 263_157,
        initialPlan: 178_571,
        daysLeft: 19,
        projected: true,
      })
    })

    it('target tabungan tanpa deadline melanggar kontrak: RangeError', () => {
      expect(() =>
        computeDailyLimitView({
          ...projectedInput,
          primaryGoal: makeGoal({ deadline: null }),
        }),
      ).toThrow(RangeError)
    })
  })

  describe('resolveBudgetPeriod', () => {
    it('hari ini di dalam periode: periode anggaran itu sendiri', () => {
      expect(
        resolveBudgetPeriod({
          budget: makeBudget(),
          today: '2026-11-30',
          periodStartDay: 1,
        }),
      ).toEqual({
        start: '2026-11-01',
        end: '2026-11-30',
        totalDays: 30,
        daysLeft: 1,
        projected: false,
      })
    })

    it('periodStartDay berubah: periode transisi sampai batas alami berikutnya', () => {
      expect(
        resolveBudgetPeriod({
          budget: makeBudget(),
          today: '2026-12-02',
          periodStartDay: 25,
        }),
      ).toEqual({
        start: '2026-12-01',
        end: '2026-12-24',
        totalDays: 24,
        daysLeft: 23,
        projected: true,
      })
    })

    it('periode transisi yang sudah lewat: periode alami yang memuat hari ini', () => {
      expect(
        resolveBudgetPeriod({
          budget: makeBudget(),
          today: '2026-12-30',
          periodStartDay: 25,
        }),
      ).toEqual({
        start: '2026-12-25',
        end: '2027-01-24',
        totalDays: 31,
        daysLeft: 26,
        projected: true,
      })
    })
  })

  describe('previewOnboarding', () => {
    const base = { today: '2026-11-01', periodStartDay: 1 }

    it('contoh PRD: P 8 jt, T 3 jt, S 1,5 jt → F 3.500.000, B_h 116.666', () => {
      expect(
        previewOnboarding({
          ...base,
          income: 8_000_000,
          fixedTotal: 3_000_000,
          goal: {
            type: 'savings',
            targetAmount: 1_500_000,
            savedAmount: 0,
            deadline: '2026-11-30',
          },
        }),
      ).toEqual({
        F: 3_500_000,
        S: 1_500_000,
        limit: 116_666,
        rejected: false,
        maxRealistic: 5_000_000,
      })
    })

    it('tanpa target: F = P − T dan S = 0', () => {
      expect(
        previewOnboarding({
          ...base,
          income: 8_000_000,
          fixedTotal: 3_000_000,
          goal: null,
        }),
      ).toMatchObject({ F: 5_000_000, S: 0, limit: 166_666 })
    })

    it('batas pengeluaran dipotong ke P − T', () => {
      expect(
        previewOnboarding({
          ...base,
          income: 8_000_000,
          fixedTotal: 3_000_000,
          goal: { type: 'spending_cap', targetAmount: 1_000_000 },
        }),
      ).toMatchObject({ F: 1_000_000, limit: 33_333, rejected: false })
    })

    it('BR-5: tabungan melebihi P − T ditolak dengan maksimal realistis', () => {
      expect(
        previewOnboarding({
          ...base,
          income: 5_000_000,
          fixedTotal: 3_000_000,
          goal: {
            type: 'savings',
            targetAmount: 3_000_000,
            savedAmount: 0,
            deadline: '2026-11-30',
          },
        }),
      ).toEqual({
        F: -1_000_000,
        S: 3_000_000,
        limit: 0,
        rejected: true,
        maxRealistic: 2_000_000,
      })
    })

    it('di tengah periode: dibagi sisa hari (N), bukan panjang periode', () => {
      expect(
        previewOnboarding({
          income: 8_000_000,
          fixedTotal: 3_000_000,
          goal: {
            type: 'savings',
            targetAmount: 1_500_000,
            savedAmount: 0,
            deadline: '2026-11-30',
          },
          today: '2026-11-16',
          periodStartDay: 1,
        }).limit,
      ).toBe(233_333)
    })

    it('nominal tidak valid melempar RangeError dari engine', () => {
      expect(() =>
        previewOnboarding({ ...base, income: -1, fixedTotal: 0, goal: null }),
      ).toThrow(RangeError)
    })
  })
})
