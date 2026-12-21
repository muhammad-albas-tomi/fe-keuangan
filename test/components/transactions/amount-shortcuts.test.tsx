import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import {
  AmountShortcuts,
  shortcutLabel,
} from '#/components/transactions/amount-shortcuts'

describe('shortcutLabel', () => {
  it('menyingkat kelipatan ribu dan juta', () => {
    expect(shortcutLabel(5000)).toBe('5rb')
    expect(shortcutLabel(50_000)).toBe('50rb')
    expect(shortcutLabel(2_000_000)).toBe('2jt')
    expect(shortcutLabel(7500)).toBe('7.500')
  })
})

describe('AmountShortcuts', () => {
  it('menyediakan 5rb, 10rb, 20rb, 50rb dan mengisi nominal saat diketuk', async () => {
    const user = userEvent.setup()
    const onSelect = jest.fn()

    render(<AmountShortcuts value={null} onSelect={onSelect} />)

    const buttons = screen.getAllByRole('button')

    expect(buttons.map((button) => button.textContent)).toEqual([
      '5rb',
      '10rb',
      '20rb',
      '50rb',
    ])

    await user.click(screen.getByRole('button', { name: /^20rb/ }))
    expect(onSelect).toHaveBeenCalledWith(20_000)
  })

  it('nama aksesibel memuat nominal penuh dan pintasan sama ditandai terpilih', () => {
    render(<AmountShortcuts value={10_000} onSelect={jest.fn()} />)

    const ten = screen.getByRole('button', { name: /^10rb \(Rp.10\.000\)$/ })

    expect(ten).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: /^5rb/ })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
  })

  it('disabled mengunci pintasan', async () => {
    const user = userEvent.setup()
    const onSelect = jest.fn()

    render(<AmountShortcuts disabled value={null} onSelect={onSelect} />)
    await user.click(screen.getByRole('button', { name: /^5rb/ }))

    expect(onSelect).not.toHaveBeenCalled()
  })
})
