import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { ConfirmDialog } from '#/components/ui'

describe('ConfirmDialog', () => {
  it('alertdialog berlabel dengan fokus awal di tombol batal', async () => {
    const user = userEvent.setup()
    const onConfirm = jest.fn()
    const onCancel = jest.fn()

    render(
      <ConfirmDialog
        description="Semua data akan dihapus permanen."
        open
        title="Hapus akun?"
        onCancel={onCancel}
        onConfirm={onConfirm}
      />,
    )

    const dialog = screen.getByRole('alertdialog', { name: 'Hapus akun?' })
    const cancel = screen.getByRole('button', { name: 'Batal' })
    const confirm = screen.getByRole('button', { name: 'Ya, lanjutkan' })

    expect(dialog).toHaveAccessibleDescription(
      'Semua data akan dihapus permanen.',
    )
    expect(cancel).toHaveFocus()
    expect(confirm).toHaveClass('bg-teal-700')

    await user.tab()
    expect(confirm).toHaveFocus()
    await user.keyboard('{Enter}')
    expect(onConfirm).toHaveBeenCalledTimes(1)

    await user.click(cancel)
    expect(onCancel).toHaveBeenCalledTimes(1)
  })

  it('destructive memakai tombol merah dan label kustom', () => {
    render(
      <ConfirmDialog
        cancelLabel="Jangan"
        confirmLabel="Hapus"
        destructive
        open
        title="Hapus?"
        onCancel={jest.fn()}
        onConfirm={jest.fn()}
      />,
    )

    expect(screen.getByRole('button', { name: 'Hapus' })).toHaveClass(
      'bg-red-600',
    )
    expect(screen.getByRole('button', { name: 'Jangan' })).toBeInTheDocument()
  })

  it('pending mengunci kedua tombol dan mengabaikan Escape', async () => {
    const user = userEvent.setup()
    const onCancel = jest.fn()

    render(
      <ConfirmDialog
        open
        pending
        title="Keluar?"
        onCancel={onCancel}
        onConfirm={jest.fn()}
      />,
    )

    expect(screen.getByRole('button', { name: 'Batal' })).toBeDisabled()
    expect(
      screen.getByRole('button', { name: 'Ya, lanjutkan' }),
    ).toHaveAttribute('aria-busy', 'true')

    await user.keyboard('{Escape}')

    expect(onCancel).not.toHaveBeenCalled()
  })

  it('tidak merender apa pun saat tertutup', () => {
    render(
      <ConfirmDialog
        open={false}
        title="Hapus?"
        onCancel={jest.fn()}
        onConfirm={jest.fn()}
      />,
    )

    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  })
})
