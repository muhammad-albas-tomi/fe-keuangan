import { act, renderHook } from '@testing-library/react'

import { useDebouncedCallback } from '#/hooks/use-debounced-callback'

describe('hooks/use-debounced-callback', () => {
  jest.useFakeTimers()

  it('menunda eksekusi sampai delay selesai', () => {
    const callback = jest.fn()
    const { result } = renderHook(() => useDebouncedCallback(callback, 500))

    act(() => result.current('a'))
    expect(callback).not.toHaveBeenCalled()

    act(() => jest.advanceTimersByTime(499))
    expect(callback).not.toHaveBeenCalled()

    act(() => jest.advanceTimersByTime(1))
    expect(callback).toHaveBeenCalledTimes(1)
    expect(callback).toHaveBeenCalledWith('a')
  })

  it('tanpa delay memakai jeda bawaan 500 ms', () => {
    const callback = jest.fn()
    const { result } = renderHook(() => useDebouncedCallback(callback))

    act(() => result.current())
    act(() => jest.advanceTimersByTime(499))
    expect(callback).not.toHaveBeenCalled()

    act(() => jest.advanceTimersByTime(1))
    expect(callback).toHaveBeenCalledTimes(1)
  })

  it('pemanggilan beruntun hanya mengeksekusi argumen terakhir', () => {
    const callback = jest.fn()
    const { result } = renderHook(() => useDebouncedCallback(callback, 500))

    act(() => {
      result.current(1)
      jest.advanceTimersByTime(200)
      result.current(2)
      jest.advanceTimersByTime(200)
      result.current(3)
      jest.advanceTimersByTime(500)
    })

    expect(callback).toHaveBeenCalledTimes(1)
    expect(callback).toHaveBeenCalledWith(3)
  })

  it('unmount membatalkan eksekusi yang tertunda', () => {
    const callback = jest.fn()
    const { result, unmount } = renderHook(() =>
      useDebouncedCallback(callback, 500),
    )

    act(() => result.current('x'))
    unmount()

    act(() => jest.advanceTimersByTime(500))
    expect(callback).not.toHaveBeenCalled()
  })

  it('memakai callback terbaru saat timer terpicu', () => {
    const first = jest.fn()
    const second = jest.fn()
    const { result, rerender } = renderHook(
      ({ cb }) => useDebouncedCallback(cb, 500),
      { initialProps: { cb: first } },
    )

    act(() => result.current('x'))
    rerender({ cb: second })

    act(() => jest.advanceTimersByTime(500))

    expect(first).not.toHaveBeenCalled()
    expect(second).toHaveBeenCalledWith('x')
  })
})
