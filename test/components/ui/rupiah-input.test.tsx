import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createRef, useState } from 'react'

import { RupiahInput } from '#/components/ui'
import type { RupiahRejectReason } from '#/components/ui'

function Harness({
  initial = null,
  onReject,
  error,
}: {
  initial?: number | null
  onReject?: (reason: RupiahRejectReason) => void
  error?: string
}) {
  const [value, setValue] = useState<number | null>(initial)

  return (
    <>
      <RupiahInput
        error={error}
        hint="Isi nominal dalam rupiah"
        label="Saldo awal"
        value={value}
        onReject={onReject}
        onValueChange={setValue}
      />
      <output data-testid="value">{String(value)}</output>
    </>
  )
}

const valueText = () => screen.getByTestId('value').textContent

describe('RupiahInput', () => {
  it('berlabel, memakai keyboard numerik, dan bisa difokus dengan Tab', async () => {
    const user = userEvent.setup()

    render(<Harness />)

    const input = screen.getByLabelText('Saldo awal')

    expect(input).toHaveAttribute('inputmode', 'numeric')
    expect(input).toHaveAttribute('type', 'text')
    expect(input).toHaveAccessibleDescription('Isi nominal dalam rupiah')

    await user.tab()

    expect(input).toHaveFocus()
  })

  it('menyisipkan pemisah ribuan id-ID dan mengirim integer', async () => {
    const user = userEvent.setup()

    render(<Harness />)

    const input = screen.getByRole('textbox', { name: 'Saldo awal' })

    await user.type(input, '1500000')

    expect(input).toHaveValue('1.500.000')
    expect(valueText()).toBe('1500000')

    await user.clear(input)

    expect(input).toHaveValue('')
    expect(valueText()).toBe('null')
  })

  it('menerima tempelan berformat "Rp 25.000"', async () => {
    const user = userEvent.setup()

    render(<Harness />)

    const input = screen.getByLabelText('Saldo awal')

    await user.click(input)
    await user.paste('Rp 25.000')

    expect(input).toHaveValue('25.000')
    expect(valueText()).toBe('25000')
  })

  it.each([',', '-', 'e', 'a'])(
    'menolak ketikan %j (hanya integer) tanpa mengubah nilai',
    async (char) => {
      const user = userEvent.setup()
      const onReject = jest.fn()

      render(<Harness initial={1000} onReject={onReject} />)

      const input = screen.getByLabelText('Saldo awal')

      await user.type(input, char)

      expect(input).toHaveValue('1.000')
      expect(valueText()).toBe('1000')
      expect(onReject).toHaveBeenCalledWith('invalid')
    },
  )

  it('menolak nilai di atas MAX_SAFE_INTEGER', async () => {
    const user = userEvent.setup()
    const onReject = jest.fn()

    render(<Harness initial={900719925474099} onReject={onReject} />)

    const input = screen.getByLabelText('Saldo awal')

    await user.type(input, '1')

    expect(valueText()).toBe(String(Number.MAX_SAFE_INTEGER))
    expect(input).toHaveValue('9.007.199.254.740.991')
    expect(onReject).not.toHaveBeenCalled()

    await user.type(input, '0')

    expect(valueText()).toBe(String(Number.MAX_SAFE_INTEGER))
    expect(input).toHaveValue('9.007.199.254.740.991')
    expect(onReject).toHaveBeenCalledWith('tooLarge')
  })

  it('menolak tanpa onReject tetap aman', async () => {
    const user = userEvent.setup()

    render(<Harness initial={5} />)

    const input = screen.getByLabelText('Saldo awal')

    await user.type(input, ',')

    expect(input).toHaveValue('5')
  })

  it('menjaga posisi kursor setelah titik ribuan disisipkan', async () => {
    const user = userEvent.setup()

    render(<Harness initial={1000} />)

    const input = screen.getByLabelText<HTMLInputElement>('Saldo awal')

    // "1|.000" → ketik 2 → "12.000", kursor tetap setelah angka 2.
    await user.type(input, '2', {
      initialSelectionStart: 1,
      initialSelectionEnd: 1,
    })

    expect(input).toHaveValue('12.000')
    expect(input.selectionStart).toBe(2)

    // "12.000|" → ketik 0 → "120.000", kursor di akhir.
    await user.type(input, '0')

    expect(input).toHaveValue('120.000')
    expect(input.selectionStart).toBe(7)
  })

  it('mengembalikan kursor ke posisi semula saat ketikan ditolak', async () => {
    const user = userEvent.setup()

    render(<Harness initial={1000} />)

    const input = screen.getByLabelText<HTMLInputElement>('Saldo awal')

    await user.type(input, ',', {
      initialSelectionStart: 1,
      initialSelectionEnd: 1,
    })

    expect(input).toHaveValue('1.000')
    expect(input.selectionStart).toBe(1)
  })

  it('menandai error lewat aria-invalid dan role alert', () => {
    render(<Harness error="Nominal wajib diisi" />)

    const input = screen.getByLabelText('Saldo awal')

    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(input).toHaveAccessibleDescription(
      'Isi nominal dalam rupiah Nominal wajib diisi',
    )
    expect(screen.getByRole('alert')).toHaveTextContent('Nominal wajib diisi')
  })

  it('meneruskan ref ke elemen input', () => {
    const ref = createRef<HTMLInputElement>()

    render(
      <RupiahInput
        label="Batas"
        ref={ref}
        value={2500}
        onValueChange={jest.fn()}
      />,
    )

    expect(ref.current).toBe(screen.getByLabelText('Batas'))
    expect(ref.current).toHaveValue('2.500')
  })
})
