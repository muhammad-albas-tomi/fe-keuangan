import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'

import { RupiahKeypad } from '#/components/ui'

function Harness({
  initial = null,
  onReject,
  disabled,
  onSubmit,
}: {
  initial?: number | null
  onReject?: () => void
  disabled?: boolean
  onSubmit?: () => void
}) {
  const [value, setValue] = useState<number | null>(initial)

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        onSubmit?.()
      }}
    >
      <RupiahKeypad
        disabled={disabled}
        value={value}
        onReject={onReject}
        onValueChange={setValue}
      />
      <output data-testid="value">{String(value)}</output>
    </form>
  )
}

const valueText = () => screen.getByTestId('value').textContent

describe('RupiahKeypad', () => {
  it('menyediakan 1-9, 000, 0, dan hapus dalam satu grup berlabel', () => {
    render(<Harness />)

    const group = screen.getByRole('group', { name: 'Papan angka' })
    const names = screen
      .getAllByRole('button')
      .map((button) => button.textContent || button.getAttribute('aria-label'))

    expect(group).toBeInTheDocument()
    expect(names).toEqual([
      '1',
      '2',
      '3',
      '4',
      '5',
      '6',
      '7',
      '8',
      '9',
      '000',
      '0',
      'Hapus angka terakhir',
    ])
  })

  it('mengetik angka beruntun membentuk nominal', async () => {
    const user = userEvent.setup()

    render(<Harness />)

    await user.click(screen.getByRole('button', { name: '1' }))
    await user.click(screen.getByRole('button', { name: '5' }))
    await user.click(screen.getByRole('button', { name: '000' }))

    expect(valueText()).toBe('15000')
  })

  it('hapus membuang angka terakhir dan nonaktif saat kosong', async () => {
    const user = userEvent.setup()

    render(<Harness initial={120} />)

    const del = screen.getByRole('button', { name: 'Hapus angka terakhir' })

    await user.click(del)
    expect(valueText()).toBe('12')

    await user.click(del)
    await user.click(del)
    expect(valueText()).toBe('null')
    expect(del).toBeDisabled()
  })

  it('menolak angka yang melewati batas aman dan memanggil onReject', async () => {
    const user = userEvent.setup()
    const onReject = jest.fn()

    render(<Harness initial={Number.MAX_SAFE_INTEGER} onReject={onReject} />)

    await user.click(screen.getByRole('button', { name: '1' }))

    expect(valueText()).toBe(String(Number.MAX_SAFE_INTEGER))
    expect(onReject).toHaveBeenCalledTimes(1)
  })

  it('tidak mengirim form pembungkusnya saat tombol diketuk', async () => {
    const user = userEvent.setup()
    const onSubmit = jest.fn()

    render(<Harness initial={5} onSubmit={onSubmit} />)

    await user.click(screen.getByRole('button', { name: '000' }))
    await user.click(
      screen.getByRole('button', { name: 'Hapus angka terakhir' }),
    )

    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('disabled mengunci semua tombol', () => {
    render(<Harness disabled initial={5} />)

    for (const button of screen.getAllByRole('button')) {
      expect(button).toBeDisabled()
    }

    fireEvent.click(screen.getByRole('button', { name: '1' }))
    expect(valueText()).toBe('5')
  })
})
