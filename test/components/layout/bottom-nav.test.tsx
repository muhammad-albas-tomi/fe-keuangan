import { act, fireEvent, screen } from '@testing-library/react'

import { BottomNav } from '#/components/layout/bottom-nav'
import type { NavItem } from '#/components/layout/nav-items'

import { renderInRouter } from './router'

const TWO_ITEMS: ReadonlyArray<NavItem> = [
  { to: '/', label: 'Beranda', icon: 'home' },
  { to: '/sign-in', label: 'Masuk' },
]

describe('BottomNav', () => {
  it('disembunyikan bila item kurang dari dua', async () => {
    await renderInRouter(() => (
      <BottomNav items={[{ to: '/', label: 'Beranda' }]} />
    ))

    expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
  })

  it('menandai item aktif dan berpindah halaman saat diketuk', async () => {
    const router = await renderInRouter(() => <BottomNav items={TWO_ITEMS} />)

    const beranda = screen.getByRole('link', { name: 'Beranda' })
    const masuk = screen.getByRole('link', { name: 'Masuk' })

    expect(screen.getByRole('navigation', { name: 'Navigasi utama' }))
    expect(beranda).toHaveAttribute('aria-current', 'page')
    expect(beranda).toHaveClass('font-semibold')
    expect(masuk).not.toHaveAttribute('aria-current')
    // Ikon dekoratif: hanya item ber-icon yang merender SVG.
    expect(beranda.querySelector('svg[aria-hidden="true"]')).not.toBeNull()
    expect(masuk.querySelector('svg')).toBeNull()

    await act(async () => {
      fireEvent.click(masuk)
    })

    expect(router.state.location.pathname).toBe('/sign-in')
    // Beranda ('/') aktif hanya pada path persis, bukan setiap sub-path.
    expect(masuk).toHaveAttribute('aria-current', 'page')
    expect(beranda).not.toHaveAttribute('aria-current')
  })
})
