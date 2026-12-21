import { render } from '@testing-library/react'

import {
  ACCOUNT_ICONS,
  AccountIcon,
  DEFAULT_ACCOUNT_ICON,
  DEFAULT_ICON_BY_TYPE,
  isKnownAccountIcon,
} from '#/lib/accounts/icons'

// Pola kunci ikon di BE (`ACCOUNT_ICON_PATTERN`, kontrak §2.2).
const BE_ICON_PATTERN = /^[a-z0-9-]{1,32}$/

describe('ACCOUNT_ICONS', () => {
  it('semua kunci unik dan lolos validasi `icon` BE', () => {
    const keys = ACCOUNT_ICONS.map(({ key }) => key)

    expect(new Set(keys).size).toBe(keys.length)
    expect(keys.every((key) => BE_ICON_PATTERN.test(key))).toBe(true)
  })

  it('ikon bawaan dan ikon per tipe ada di set', () => {
    expect(isKnownAccountIcon(DEFAULT_ACCOUNT_ICON)).toBe(true)
    expect(Object.values(DEFAULT_ICON_BY_TYPE).every(isKnownAccountIcon)).toBe(
      true,
    )
  })
})

describe('AccountIcon', () => {
  it('kunci tak dikenal tetap menggambar ikon bawaan', () => {
    const { container: known } = render(<AccountIcon name="wallet" />)
    const { container: unknown } = render(<AccountIcon name="tidak-ada" />)

    expect(unknown.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
    expect(unknown.innerHTML).toBe(known.innerHTML)
  })
})
