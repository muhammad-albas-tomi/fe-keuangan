import { act, renderHook } from '@testing-library/react'

import { useOnlineStatus } from '#/hooks/use-online-status'

describe('useOnlineStatus', () => {
  afterEach(() => jest.restoreAllMocks())

  it('mengikuti event online/offline peramban', () => {
    const onLine = jest.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    const { result } = renderHook(() => useOnlineStatus())

    expect(result.current).toBe(false)

    act(() => {
      onLine.mockReturnValue(true)
      window.dispatchEvent(new Event('online'))
    })

    expect(result.current).toBe(true)

    act(() => {
      onLine.mockReturnValue(false)
      window.dispatchEvent(new Event('offline'))
    })

    expect(result.current).toBe(false)
  })

  it('berhenti mendengarkan event setelah unmount', () => {
    const remove = jest.spyOn(window, 'removeEventListener')
    const { unmount } = renderHook(() => useOnlineStatus())

    unmount()

    expect(remove).toHaveBeenCalledWith('online', expect.any(Function))
    expect(remove).toHaveBeenCalledWith('offline', expect.any(Function))
  })
})
