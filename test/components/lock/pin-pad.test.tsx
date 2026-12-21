import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'

import { PinPad } from '#/components/lock'
import type { PinPadProps } from '#/components/lock'

function dots() {
  return screen.getByRole('img', { name: /digit terisi/ })
}

describe('PinPad', () => {
  it('berupa grup bernama label dengan tombol 0-9, hapus, dan 0 digit terisi', () => {
    render(<PinPad label="Masukkan PIN" onComplete={jest.fn()} />)

    expect(screen.getByRole('group', { name: 'Masukkan PIN' })).toBeVisible()
    expect(dots()).toHaveAccessibleName('0 dari 6 digit terisi')

    for (const digit of '0123456789') {
      expect(screen.getByRole('button', { name: digit })).toBeEnabled()
    }

    expect(
      screen.getByRole('button', { name: 'Hapus digit terakhir' }),
    ).toBeEnabled()
  })

  it('memanggil onComplete sekali dengan 6 digit yang diketuk, lalu mengosongkan pad', async () => {
    const user = userEvent.setup()
    const onComplete = jest.fn()

    render(<PinPad label="PIN" onComplete={onComplete} />)

    for (const digit of '120345') {
      await user.click(screen.getByRole('button', { name: digit }))

      if (digit !== '5') expect(onComplete).not.toHaveBeenCalled()
    }

    expect(onComplete).toHaveBeenCalledTimes(1)
    expect(onComplete).toHaveBeenCalledWith('120345')
    expect(dots()).toHaveAccessibleName('0 dari 6 digit terisi')
  })

  it('menerima keyboard fisik (baris angka dan numpad) dan Backspace', async () => {
    const user = userEvent.setup()
    const onComplete = jest.fn()

    render(<PinPad label="PIN" onComplete={onComplete} />)

    await user.keyboard('12')

    expect(dots()).toHaveAccessibleName('2 dari 6 digit terisi')

    await user.keyboard('{Backspace}')

    expect(dots()).toHaveAccessibleName('1 dari 6 digit terisi')

    // Numpad dengan NumLock menyala: key '9', code 'Numpad9'.
    fireEvent.keyDown(document.body, { key: '9', code: 'Numpad9' })
    await user.keyboard('8765')

    expect(onComplete).toHaveBeenCalledWith('198765')
  })

  it('mengabaikan huruf, kombinasi Ctrl/Meta, dan ketikan di kolom isian lain', async () => {
    const user = userEvent.setup()
    const onComplete = jest.fn()

    render(
      <>
        <input aria-label="Catatan" />
        <PinPad label="PIN" onComplete={onComplete} />
      </>,
    )

    await user.keyboard('ab{Control>}1{/Control}{Meta>}2{/Meta}')

    expect(dots()).toHaveAccessibleName('0 dari 6 digit terisi')

    await user.click(screen.getByLabelText('Catatan'))
    await user.keyboard('123456')

    expect(onComplete).not.toHaveBeenCalled()
    expect(screen.getByLabelText('Catatan')).toHaveValue('123456')
  })

  it('Backspace di pad kosong tidak melakukan apa-apa', async () => {
    const user = userEvent.setup()

    render(<PinPad label="PIN" onComplete={jest.fn()} />)

    await user.keyboard('{Backspace}')
    await user.click(
      screen.getByRole('button', { name: 'Hapus digit terakhir' }),
    )

    expect(dots()).toHaveAccessibleName('0 dari 6 digit terisi')
  })

  it('tombol hapus mengurangi satu digit', async () => {
    const user = userEvent.setup()

    render(<PinPad label="PIN" onComplete={jest.fn()} />)

    await user.click(screen.getByRole('button', { name: '4' }))
    await user.click(screen.getByRole('button', { name: '7' }))
    await user.click(
      screen.getByRole('button', { name: 'Hapus digit terakhir' }),
    )

    expect(dots()).toHaveAccessibleName('1 dari 6 digit terisi')
  })

  it('disabled menonaktifkan tombol dan keyboard, dan menandai aria-busy', async () => {
    const user = userEvent.setup()
    const onComplete = jest.fn()

    render(<PinPad disabled label="PIN" onComplete={onComplete} />)

    expect(screen.getByRole('group', { name: 'PIN' })).toHaveAttribute(
      'aria-busy',
      'true',
    )

    for (const button of screen.getAllByRole('button')) {
      expect(button).toBeDisabled()
    }

    await user.keyboard('123456')

    expect(onComplete).not.toHaveBeenCalled()
    expect(dots()).toHaveAccessibleName('0 dari 6 digit terisi')
  })

  it('menampilkan error saat pad kosong dan menyembunyikannya saat mengetik lagi', async () => {
    const user = userEvent.setup()

    render(<PinPad error="PIN salah." label="PIN" onComplete={jest.fn()} />)

    expect(screen.getByRole('alert')).toHaveTextContent('PIN salah.')
    expect(
      screen.getByRole('group', { name: 'PIN' }),
    ).toHaveAccessibleDescription('PIN salah.')

    await user.keyboard('1')

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  // Pemanggil asli menyalakan `disabled` selama memeriksa PIN.
  function Harness({ check }: { check: (pin: string) => Promise<boolean> }) {
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState<string | null>(null)

    async function handleComplete(pin: string) {
      setBusy(true)
      setError(null)

      const valid = await check(pin)

      setError(valid ? null : 'PIN salah.')
      setBusy(false)
    }

    return (
      <PinPad
        disabled={busy}
        error={error}
        label="PIN"
        onComplete={(pin) => void handleComplete(pin)}
      />
    )
  }

  it('menahan digit saat disabled lalu mengosongkan pad dan menampilkan error', async () => {
    const user = userEvent.setup({ delay: null })
    let finish: (valid: boolean) => void = () => undefined
    const check = jest.fn(
      () => new Promise<boolean>((resolve) => (finish = resolve)),
    )

    render(<Harness check={check} />)

    await user.keyboard('111222')

    // Selama diperiksa: titik tetap penuh dan pad terkunci.
    expect(check).toHaveBeenCalledWith('111222')
    expect(dots()).toHaveAccessibleName('6 dari 6 digit terisi')
    expect(screen.getByRole('button', { name: '1' })).toBeDisabled()

    await act(async () => finish(false))

    expect(screen.getByRole('alert')).toHaveTextContent('PIN salah.')
    expect(dots()).toHaveAccessibleName('0 dari 6 digit terisi')
    expect(screen.getByRole('button', { name: '1' })).toBeEnabled()

    // Percobaan kedua: error hilang selama diperiksa dan pad terbuka lagi.
    await user.keyboard('333444')

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()

    await act(async () => finish(true))

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(dots()).toHaveAccessibleName('0 dari 6 digit terisi')
    expect(check).toHaveBeenCalledTimes(2)
  })

  it('disabled permanen dengan error (mis. terkunci) tetap menampilkan error dan pad kosong', async () => {
    const user = userEvent.setup({ delay: null })
    const onComplete = jest.fn()
    const { rerender } = render(<PinPad label="PIN" onComplete={onComplete} />)

    await user.keyboard('123456')
    rerender(
      <PinPad disabled error="Terkunci." label="PIN" onComplete={onComplete} />,
    )

    expect(screen.getByRole('alert')).toHaveTextContent('Terkunci.')
    expect(dots()).toHaveAccessibleName('0 dari 6 digit terisi')
  })

  it('memasang pendengar keyboard sekali dan tetap memakai onComplete terbaru', async () => {
    const user = userEvent.setup({ delay: null })
    const add = jest.spyOn(document, 'addEventListener')
    const first = jest.fn()
    const second = jest.fn()
    const { rerender } = render(<PinPad label="PIN" onComplete={first} />)

    await user.keyboard('123')
    rerender(<PinPad label="PIN lain" onComplete={second} />)
    await user.keyboard('456')

    expect(add.mock.calls.filter(([type]) => type === 'keydown')).toHaveLength(
      1,
    )
    expect(first).not.toHaveBeenCalled()
    expect(second).toHaveBeenCalledWith('123456')

    add.mockRestore()
  })

  it('melepas pendengar keyboard saat unmount', async () => {
    const user = userEvent.setup()
    const onComplete = jest.fn()
    const props: PinPadProps = { label: 'PIN', onComplete }
    const { unmount } = render(<PinPad {...props} />)

    unmount()
    await user.keyboard('123456')

    expect(onComplete).not.toHaveBeenCalled()
  })
})
