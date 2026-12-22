import { captureException } from '@sentry/react'
import { act, fireEvent, render, screen } from '@testing-library/react'

import { PwaUpdatePrompt } from '#/components/pwa/pwa-update-prompt'

import { pwaRegisterMock } from '../../mocks/pwa-register'

jest.mock('@sentry/react', () => ({ captureException: jest.fn() }))

describe('PwaUpdatePrompt', () => {
  beforeEach(() => pwaRegisterMock.reset())

  it('tidak menampilkan apa pun selama tidak ada pembaruan', () => {
    render(<PwaUpdatePrompt />)

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('melaporkan kegagalan registrasi service worker ke Sentry', () => {
    render(<PwaUpdatePrompt />)

    const error = new Error('gagal daftar')
    pwaRegisterMock.options?.onRegisterError?.(error)

    expect(captureException).toHaveBeenCalledWith(error)
  })

  it('memuat ulang ke versi baru hanya setelah pengguna setuju', () => {
    pwaRegisterMock.needRefresh = true
    render(<PwaUpdatePrompt />)

    expect(screen.getByRole('alert')).toHaveTextContent('Versi baru tersedia.')
    expect(pwaRegisterMock.updateServiceWorker).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Muat ulang' }))

    expect(pwaRegisterMock.updateServiceWorker).toHaveBeenCalledWith(true)
  })

  it('menunda pembaruan saat pengguna memilih Nanti', () => {
    pwaRegisterMock.needRefresh = true
    render(<PwaUpdatePrompt />)

    fireEvent.click(screen.getByRole('button', { name: 'Nanti' }))

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(pwaRegisterMock.updateServiceWorker).not.toHaveBeenCalled()
  })

  it('memberi tahu aplikasi siap offline dan bisa ditutup', () => {
    pwaRegisterMock.offlineReady = true
    render(<PwaUpdatePrompt />)

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Aplikasi siap dipakai saat offline.',
    )
    expect(
      screen.queryByRole('button', { name: 'Muat ulang' }),
    ).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Tutup' }))

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('menyembunyikan kabar siap offline sendiri, tetapi tidak tawaran versi baru', () => {
    jest.useFakeTimers()

    try {
      pwaRegisterMock.offlineReady = true
      const { unmount } = render(<PwaUpdatePrompt />)

      act(() => {
        jest.advanceTimersByTime(6_000)
      })

      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      unmount()

      pwaRegisterMock.offlineReady = false
      pwaRegisterMock.needRefresh = true
      render(<PwaUpdatePrompt />)

      act(() => {
        jest.advanceTimersByTime(60_000)
      })

      expect(screen.getByRole('alert')).toHaveTextContent(
        'Versi baru tersedia.',
      )
    } finally {
      jest.useRealTimers()
    }
  })
})
