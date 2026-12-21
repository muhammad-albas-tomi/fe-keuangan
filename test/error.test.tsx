import * as Sentry from '@sentry/react'
import { fireEvent, render, screen } from '@testing-library/react'

import { Error as ErrorComponent } from '#/error'

jest.mock('@sentry/react', () => ({ captureException: jest.fn() }))

describe('Error', () => {
  it('melaporkan error ke Sentry sekali dan memanggil reset saat Try Again diklik', () => {
    const error = new Error('boom')
    const reset = jest.fn()

    const { rerender } = render(<ErrorComponent error={error} reset={reset} />)
    rerender(<ErrorComponent error={error} reset={reset} />)

    expect(Sentry.captureException).toHaveBeenCalledTimes(1)
    expect(Sentry.captureException).toHaveBeenCalledWith(error)

    fireEvent.click(screen.getByRole('button', { name: 'Try Again' }))
    expect(reset).toHaveBeenCalledTimes(1)
  })
})
