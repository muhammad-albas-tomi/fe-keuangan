import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { UserEvent } from '@testing-library/user-event'
import { useState } from 'react'

import {
  Button,
  ConfirmDialog,
  Dialog,
  Sheet,
  TextField,
} from '#/components/ui'

function SheetHarness({ onClose }: { onClose?: () => void }) {
  const [open, setOpen] = useState(false)

  return (
    <>
      <Button onClick={() => setOpen(true)}>Tambah akun</Button>
      <Sheet
        description="Isi data akun baru"
        footer={<Button onClick={() => setOpen(false)}>Simpan</Button>}
        open={open}
        title="Akun baru"
        onClose={() => {
          onClose?.()
          setOpen(false)
        }}
      >
        <TextField label="Nama akun" />
        <TextField label="Catatan" />
      </Sheet>
    </>
  )
}

describe('Dialog / Sheet', () => {
  afterEach(() => {
    document.body.style.overflow = ''
  })

  it('tidak merender apa pun saat tertutup', () => {
    render(
      <Dialog open={false} title="Judul" onClose={jest.fn()}>
        Isi
      </Dialog>,
    )

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('modal berlabel; fokus ke kontrol pertama lalu kembali ke pemicu', async () => {
    const user = userEvent.setup()

    render(<SheetHarness />)

    const trigger = screen.getByRole('button', { name: 'Tambah akun' })

    await user.click(trigger)

    const dialog = screen.getByRole('dialog', { name: 'Akun baru' })

    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(dialog).toHaveAccessibleDescription('Isi data akun baru')
    expect(screen.getByLabelText('Nama akun')).toHaveFocus()
    expect(document.body.style.overflow).toBe('hidden')

    await user.click(screen.getByRole('button', { name: 'Simpan' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
    expect(document.body.style.overflow).toBe('')
  })

  it('Tab dan Shift+Tab berputar di dalam dialog', async () => {
    const user = userEvent.setup()

    render(<SheetHarness />)

    await user.click(screen.getByRole('button', { name: 'Tambah akun' }))

    const close = screen.getByRole('button', { name: 'Tutup' })
    const name = screen.getByLabelText('Nama akun')
    const note = screen.getByLabelText('Catatan')
    const save = screen.getByRole('button', { name: 'Simpan' })

    await user.tab()
    expect(note).toHaveFocus()
    await user.tab()
    expect(save).toHaveFocus()
    await user.tab()
    expect(close).toHaveFocus()
    await user.tab({ shift: true })
    expect(save).toHaveFocus()
    await user.tab({ shift: true })
    await user.tab({ shift: true })
    expect(name).toHaveFocus()
  })

  it.each([
    ['Escape', (user: UserEvent) => user.keyboard('{Escape}')],
    [
      'tombol Tutup',
      (user: UserEvent) =>
        user.click(screen.getByRole('button', { name: 'Tutup' })),
    ],
    [
      'ketukan latar',
      (user: UserEvent) => user.click(screen.getByTestId('dialog-backdrop')),
    ],
  ])('menutup lewat %s', async (_, act) => {
    const user = userEvent.setup()
    const onClose = jest.fn()

    render(<SheetHarness onClose={onClose} />)

    await user.click(screen.getByRole('button', { name: 'Tambah akun' }))
    await act(user)

    expect(onClose).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('ketukan di dalam panel tidak menutup dialog', async () => {
    const user = userEvent.setup()
    const onClose = jest.fn()

    render(
      <Dialog open title="Info" onClose={onClose}>
        <p>Isi dialog</p>
      </Dialog>,
    )

    await user.click(screen.getByText('Isi dialog'))

    expect(onClose).not.toHaveBeenCalled()
  })

  it('tanpa kontrol di konten, panel yang difokus dan Tab masuk ke dalam', async () => {
    const user = userEvent.setup()

    render(
      <Dialog
        footer={<Button>Oke</Button>}
        open
        title="Info"
        onClose={jest.fn()}
      >
        <p>Hanya teks</p>
      </Dialog>,
    )

    const dialog = screen.getByRole('dialog', { name: 'Info' })

    expect(dialog).toHaveFocus()

    await user.tab()
    expect(screen.getByRole('button', { name: 'Tutup' })).toHaveFocus()

    dialog.focus()
    await user.tab({ shift: true })
    expect(screen.getByRole('button', { name: 'Oke' })).toHaveFocus()
  })

  it('dismissible=false: tanpa tombol tutup, Escape/latar diabaikan, Tab terkunci', async () => {
    const user = userEvent.setup()
    const onClose = jest.fn()

    render(
      <Dialog dismissible={false} open title="Memproses" onClose={onClose}>
        <p>Tunggu sebentar</p>
      </Dialog>,
    )

    const dialog = screen.getByRole('dialog', { name: 'Memproses' })

    expect(
      screen.queryByRole('button', { name: 'Tutup' }),
    ).not.toBeInTheDocument()
    expect(dialog).not.toHaveAccessibleDescription()

    await user.keyboard('{Escape}')
    await user.click(screen.getByTestId('dialog-backdrop'))
    await user.tab()

    expect(onClose).not.toHaveBeenCalled()
    expect(dialog).toHaveFocus()
  })

  it('Escape di dialog bertumpuk hanya menutup dialog teratas', async () => {
    const user = userEvent.setup()
    const onSheetClose = jest.fn()

    function Nested() {
      const [confirming, setConfirming] = useState(false)

      return (
        <Sheet open title="Ubah akun" onClose={onSheetClose}>
          <Button onClick={() => setConfirming(true)}>Arsipkan</Button>
          <ConfirmDialog
            open={confirming}
            title="Arsipkan akun?"
            onCancel={() => setConfirming(false)}
            onConfirm={jest.fn()}
          />
        </Sheet>
      )
    }

    render(<Nested />)

    const archive = screen.getByRole('button', { name: 'Arsipkan' })

    expect(archive).toHaveFocus()

    await user.click(archive)
    expect(screen.getByRole('button', { name: 'Batal' })).toHaveFocus()

    await user.keyboard('{Escape}')

    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(
      screen.getByRole('dialog', { name: 'Ubah akun' }),
    ).toBeInTheDocument()
    expect(onSheetClose).not.toHaveBeenCalled()
    expect(archive).toHaveFocus()
  })
})
