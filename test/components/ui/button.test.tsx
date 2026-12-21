import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { Button } from '#/components/ui'

describe('Button', () => {
  it('default type="button" agar tidak mengirim form tanpa sengaja', async () => {
    const user = userEvent.setup()
    const onSubmit = jest.fn((event: React.FormEvent) => event.preventDefault())
    const onClick = jest.fn()

    render(
      <form onSubmit={onSubmit}>
        <Button onClick={onClick}>Simpan</Button>
      </form>,
    )

    const button = screen.getByRole('button', { name: 'Simpan' })

    expect(button).toHaveAttribute('type', 'button')

    await user.click(button)

    expect(onClick).toHaveBeenCalledTimes(1)
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('bisa difokus dan diaktifkan dengan keyboard', async () => {
    const user = userEvent.setup()
    const onSubmit = jest.fn((event: React.FormEvent) => event.preventDefault())

    render(
      <form onSubmit={onSubmit}>
        <Button type="submit">Kirim</Button>
      </form>,
    )

    await user.tab()

    expect(screen.getByRole('button', { name: 'Kirim' })).toHaveFocus()

    await user.keyboard('{Enter}')

    expect(onSubmit).toHaveBeenCalledTimes(1)
  })

  it('loading mengunci tombol, menandai aria-busy, dan memakai loadingText', async () => {
    const user = userEvent.setup()
    const onClick = jest.fn()

    render(
      <Button loading loadingText="Menyimpan…" onClick={onClick}>
        Simpan
      </Button>,
    )

    const button = screen.getByRole('button', { name: 'Menyimpan…' })

    expect(button).toBeDisabled()
    expect(button).toHaveAttribute('aria-busy', 'true')

    await user.click(button)

    expect(onClick).not.toHaveBeenCalled()
  })

  it('loading tanpa loadingText tetap menampilkan children', () => {
    render(<Button loading>Simpan</Button>)

    expect(screen.getByRole('button', { name: 'Simpan' })).toBeDisabled()
  })

  it('menerapkan varian dan lebar penuh', () => {
    render(
      <Button fullWidth className="mt-2" variant="danger">
        Hapus
      </Button>,
    )

    const button = screen.getByRole('button', { name: 'Hapus' })

    expect(button).toHaveClass('bg-red-600', 'w-full', 'mt-2')
    expect(button).not.toHaveAttribute('aria-busy')
  })
})
