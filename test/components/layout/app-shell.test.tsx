import { act, screen } from '@testing-library/react'

import { AppShell } from '#/components/layout/app-shell'
import { requestPersistentStorage } from '#/lib/pwa/persist-storage'

import { renderInRouter } from './router'

jest.mock('#/lib/pwa/persist-storage', () => ({
  requestPersistentStorage: jest.fn().mockResolvedValue('persisted'),
}))

describe('AppShell', () => {
  beforeEach(() => jest.mocked(requestPersistentStorage).mockClear())
  afterEach(() => jest.restoreAllMocks())

  it('merender halaman anak di dalam kolom mobile-first', async () => {
    await renderInRouter(AppShell, '/sign-in')

    const shell = screen.getByTestId('app-shell')

    expect(shell).toHaveClass('max-w-md', 'mx-auto')
    expect(shell).toContainElement(screen.getByRole('main'))
    expect(screen.getByRole('main')).toHaveTextContent('halaman /sign-in')
  })

  it('meminta penyimpanan persisten saat mount', async () => {
    await renderInRouter(AppShell)

    expect(requestPersistentStorage).toHaveBeenCalledTimes(1)
  })

  it('menampilkan banner offline di dalam kerangka', async () => {
    await renderInRouter(AppShell)

    jest.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    act(() => {
      window.dispatchEvent(new Event('offline'))
    })

    expect(screen.getByTestId('app-shell')).toContainElement(
      screen.getByRole('status'),
    )
  })
})
