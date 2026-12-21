import { screen } from '@testing-library/react'

import { AppShell } from '#/components/layout/app-shell'

import { renderInRouter } from './router'

describe('AppShell', () => {
  it('merender halaman anak di dalam kolom mobile-first', async () => {
    await renderInRouter(AppShell, '/sign-in')

    const shell = screen.getByTestId('app-shell')

    expect(shell).toHaveClass('max-w-md', 'mx-auto')
    expect(shell).toContainElement(screen.getByRole('main'))
    expect(screen.getByRole('main')).toHaveTextContent('halaman /sign-in')
  })
})
