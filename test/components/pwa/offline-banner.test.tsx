import { act, render, screen } from '@testing-library/react'

import { OfflineBanner } from '#/components/pwa/offline-banner'

function setOnline(online: boolean) {
  jest.spyOn(navigator, 'onLine', 'get').mockReturnValue(online)
  window.dispatchEvent(new Event(online ? 'online' : 'offline'))
}

describe('OfflineBanner', () => {
  afterEach(() => jest.restoreAllMocks())

  it('muncul saat koneksi putus dan hilang saat kembali online', () => {
    render(<OfflineBanner />)

    expect(screen.queryByRole('status')).not.toBeInTheDocument()

    act(() => setOnline(false))

    expect(screen.getByRole('status')).toHaveTextContent('Sedang offline.')

    act(() => setOnline(true))

    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })
})
