import { act, fireEvent, renderHook } from '@testing-library/react'

import { IDLE_LOCK_MS } from '#/lib/lock/gate'
import { getPinStatus } from '#/lib/lock/pin'
import { defaultLockState, lockStore } from '#/lib/lock/store'
import { useBackgroundLock, useIdleLock } from '#/lib/lock/triggers'

// Tanpa IndexedDB: pembacaan PIN (hanya bila status belum pasti) ditiru.
jest.mock('#/lib/lock/pin', () => ({ getPinStatus: jest.fn() }))

const ACTIVITY: Array<[string, () => void]> = [
  ['pointer', () => fireEvent.pointerMove(document.body)],
  ['keyboard', () => fireEvent.keyDown(document.body, { key: 'a' })],
  ['scroll', () => fireEvent.scroll(document.body)],
  ['sentuhan', () => fireEvent.touchStart(document.body)],
]

function open({ pinConfigured = true } = {}) {
  lockStore.setState({ locked: false, pinConfigured })
}

function advance(ms: number) {
  act(() => {
    jest.advanceTimersByTime(ms)
  })
}

beforeEach(() => {
  jest.useFakeTimers()
  lockStore.setState(defaultLockState)
  jest
    .mocked(getPinStatus)
    .mockResolvedValue({ configured: false, failedAttempts: 0, locked: false })
})

afterEach(() => {
  jest.useRealTimers()
})

describe('useIdleLock', () => {
  it('mengunci tepat setelah 60 detik tanpa aktivitas', () => {
    open()
    renderHook(() => useIdleLock(IDLE_LOCK_MS))

    advance(IDLE_LOCK_MS - 1)
    expect(lockStore.getState().locked).toBe(false)

    advance(1)
    expect(lockStore.getState().locked).toBe(true)
  })

  it.each(ACTIVITY)(
    'aktivitas %s menunda kunci 60 detik lagi',
    (_name, act_) => {
      open()
      renderHook(() => useIdleLock(IDLE_LOCK_MS))

      advance(IDLE_LOCK_MS - 1_000)
      act(act_)
      advance(IDLE_LOCK_MS - 1)

      expect(lockStore.getState().locked).toBe(false)

      advance(1)

      expect(lockStore.getState().locked).toBe(true)
    },
  )

  it('jam dinding mundur tidak menunda kunci 60 detik', () => {
    open()
    renderHook(() => useIdleLock(IDLE_LOCK_MS))

    advance(IDLE_LOCK_MS - 1_000)
    // Pengguna/NTP memundurkan jam dinding satu jam.
    const wallNow = Date.now()
    const dateNow = jest.spyOn(Date, 'now').mockReturnValue(wallNow - 3_600_000)

    advance(1_000)

    expect(lockStore.getState().locked).toBe(true)

    dateNow.mockRestore()
  })

  it('scroll di dalam elemen (tidak menggelembung) tetap dihitung', () => {
    open()
    renderHook(() => useIdleLock(IDLE_LOCK_MS))
    const list = document.body.appendChild(document.createElement('div'))

    advance(IDLE_LOCK_MS - 1_000)
    act(() => {
      list.dispatchEvent(new Event('scroll', { bubbles: false }))
    })
    advance(IDLE_LOCK_MS - 1)

    expect(lockStore.getState().locked).toBe(false)

    list.remove()
  })

  it('tanpa PIN tidak mengunci, tetapi memeriksa lagi tiap periode (PIN bisa dibuat)', async () => {
    open({ pinConfigured: false })
    renderHook(() => useIdleLock(IDLE_LOCK_MS))

    advance(IDLE_LOCK_MS)
    await act(async () => undefined)
    advance(IDLE_LOCK_MS)
    await act(async () => undefined)

    expect(getPinStatus).toHaveBeenCalledTimes(2)
    expect(lockStore.getState().locked).toBe(false)

    jest
      .mocked(getPinStatus)
      .mockResolvedValue({ configured: true, failedAttempts: 0, locked: false })
    advance(IDLE_LOCK_MS)
    await act(async () => undefined)

    expect(lockStore.getState().locked).toBe(true)
  })

  it('tidak berjalan saat sudah terkunci; berjalan lagi setelah dibuka', () => {
    const addListener = jest.spyOn(document, 'addEventListener')

    lockStore.setState({ locked: true, pinConfigured: true })
    renderHook(() => useIdleLock(IDLE_LOCK_MS))

    expect(addListener).not.toHaveBeenCalledWith(
      'pointermove',
      expect.anything(),
      expect.anything(),
    )
    expect(jest.getTimerCount()).toBe(0)

    act(() => lockStore.getState().unlock())
    advance(IDLE_LOCK_MS)

    expect(lockStore.getState().locked).toBe(true)

    addListener.mockRestore()
  })

  it('melepas pendengar dan pewaktu saat dilepas', () => {
    open()
    const { unmount } = renderHook(() => useIdleLock(IDLE_LOCK_MS))

    unmount()
    advance(IDLE_LOCK_MS * 2)

    expect(jest.getTimerCount()).toBe(0)
    expect(lockStore.getState().locked).toBe(false)
  })
})

describe('useBackgroundLock', () => {
  function setVisibility(state: 'hidden' | 'visible') {
    Object.defineProperty(document, 'visibilityState', {
      value: state,
      configurable: true,
    })
    fireEvent(document, new Event('visibilitychange'))
  }

  afterEach(() => setVisibility('visible'))

  it.each(['hidden', 'visible'] as const)(
    'visibilitychange %s mengunci seketika (tanpa ambang waktu)',
    (state) => {
      open()
      renderHook(() => useBackgroundLock())

      act(() => setVisibility(state))

      expect(lockStore.getState().locked).toBe(true)
    },
  )

  it('hidden lalu visible: tetap terkunci sampai PIN benar', () => {
    open()
    renderHook(() => useBackgroundLock())

    act(() => setVisibility('hidden'))
    act(() => setVisibility('visible'))

    expect(lockStore.getState().locked).toBe(true)
  })

  it('melepas pendengar saat dilepas', () => {
    open()
    const { unmount } = renderHook(() => useBackgroundLock())

    unmount()
    act(() => setVisibility('hidden'))

    expect(lockStore.getState().locked).toBe(false)
  })
})
