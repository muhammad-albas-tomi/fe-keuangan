import type { ReactNode } from 'react'

import { Button } from './button'
import { Dialog } from './dialog'

export interface ConfirmDialogProps {
  open: boolean
  title: ReactNode
  description?: ReactNode
  confirmLabel?: string
  cancelLabel?: string
  /** Tombol konfirmasi merah untuk aksi merusak (hapus, keluar). */
  destructive?: boolean
  /** Aksi sedang berjalan: tombol dikunci dan dialog tidak bisa ditutup. */
  pending?: boolean
  onConfirm: () => void
  onCancel: () => void
}

// role="alertdialog" dan fokus awal di tombol batal: Enter yang tidak sengaja
// tidak langsung menjalankan aksi merusak.
export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Ya, lanjutkan',
  cancelLabel = 'Batal',
  destructive = false,
  pending = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  return (
    <Dialog
      description={description}
      dismissible={!pending}
      footer={
        <>
          <Button
            autoFocus
            disabled={pending}
            variant="secondary"
            onClick={onCancel}
          >
            {cancelLabel}
          </Button>
          <Button
            loading={pending}
            variant={destructive ? 'danger' : 'primary'}
            onClick={onConfirm}
          >
            {confirmLabel}
          </Button>
        </>
      }
      open={open}
      role="alertdialog"
      title={title}
      onClose={onCancel}
    />
  )
}
