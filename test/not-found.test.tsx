import { render, screen } from '@testing-library/react'

import { NotFound } from '#/not-found'

describe('NotFound', () => {
  it('menampilkan teks Not Found', () => {
    render(<NotFound />)

    expect(
      screen.getByRole('heading', { name: 'Not Found' }),
    ).toBeInTheDocument()
  })
})
