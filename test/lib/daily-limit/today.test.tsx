import { act, renderHook } from '@testing-library/react'

import {
  localDateIn,
  msUntilNextLocalDay,
  useToday,
} from '#/lib/daily-limit/today'

// 16:59:30Z = 23:59:30 WIB (UTC+7) pada 21 Des 2026.
const BEFORE_MIDNIGHT_WIB = new Date('2026-12-21T16:59:30.000Z')

describe('lib/daily-limit/today', () => {
  describe('localDateIn', () => {
    it('tanggal mengikuti zona waktu pengguna, bukan UTC', () => {
      const instant = new Date('2026-12-21T17:30:00.000Z')

      expect(localDateIn('Asia/Jakarta', instant)).toBe('2026-12-22')
      expect(localDateIn('UTC', instant)).toBe('2026-12-21')
      // WIT (UTC+9) sudah lewat tengah malam lebih dulu daripada WIB.
      expect(
        localDateIn('Asia/Jayapura', new Date('2026-12-21T15:30:00.000Z')),
      ).toBe('2026-12-22')
      expect(
        localDateIn('Asia/Jakarta', new Date('2026-12-21T15:30:00.000Z')),
      ).toBe('2026-12-21')
    })
  })

  describe('msUntilNextLocalDay', () => {
    it('menghitung sisa milidetik sampai tengah malam lokal', () => {
      expect(msUntilNextLocalDay('Asia/Jakarta', BEFORE_MIDNIGHT_WIB)).toBe(
        30_000,
      )
      expect(
        msUntilNextLocalDay(
          'Asia/Jakarta',
          new Date('2026-12-21T05:00:00.250Z'),
        ),
      ).toBe(12 * 3_600_000 - 250)
      // Zona lain, offset berbeda (WITA, UTC+8).
      expect(msUntilNextLocalDay('Asia/Makassar', BEFORE_MIDNIGHT_WIB)).toBe(
        23 * 3_600_000 + 30_000,
      )
    })

    it('tepat tengah malam: hari baru sudah mulai, sisa satu hari penuh', () => {
      expect(
        msUntilNextLocalDay(
          'Asia/Jakarta',
          new Date('2026-12-21T17:00:00.000Z'),
        ),
      ).toBe(86_400_000)
    })
  })

  describe('useToday', () => {
    beforeEach(() => {
      jest.useFakeTimers({ now: BEFORE_MIDNIGHT_WIB })
    })

    afterEach(() => {
      jest.useRealTimers()
    })

    it('berganti tepat pada tengah malam lokal, lalu tiap tengah malam', () => {
      const { result } = renderHook(() => useToday('Asia/Jakarta'))

      expect(result.current).toBe('2026-12-21')

      act(() => {
        jest.advanceTimersByTime(29_999)
      })
      expect(result.current).toBe('2026-12-21')

      act(() => {
        jest.advanceTimersByTime(1)
      })
      expect(result.current).toBe('2026-12-22')

      act(() => {
        jest.advanceTimersByTime(86_400_000)
      })
      expect(result.current).toBe('2026-12-23')
    })

    it('tab kembali terlihat setelah timer tertahan: tanggal dihitung ulang', () => {
      const { result } = renderHook(() => useToday('Asia/Jakarta'))

      // Perangkat tidur dua hari; timer tidak sempat berbunyi.
      jest.setSystemTime(new Date('2026-12-23T05:00:00.000Z'))
      expect(result.current).toBe('2026-12-21')

      act(() => {
        document.dispatchEvent(new Event('visibilitychange'))
      })

      expect(result.current).toBe('2026-12-23')
    })

    it('ganti zona waktu langsung menghitung ulang tanggal', () => {
      const { result, rerender } = renderHook(({ zone }) => useToday(zone), {
        initialProps: { zone: 'Asia/Jakarta' },
      })

      expect(result.current).toBe('2026-12-21')

      rerender({ zone: 'Asia/Jayapura' })

      expect(result.current).toBe('2026-12-22')
    })

    it('melepas timer dan pendengar saat dilepas', () => {
      const { unmount } = renderHook(() => useToday('Asia/Jakarta'))

      unmount()

      expect(jest.getTimerCount()).toBe(0)
    })
  })
})
