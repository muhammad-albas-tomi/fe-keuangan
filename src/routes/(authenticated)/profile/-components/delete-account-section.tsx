import { useId, useState } from 'react'

import { Button, Dialog, TextField } from '#/components/ui'
import { deleteAccountAction } from '#/lib/auth'
import { profileNavigation } from '#/lib/profile/navigation'

export function DeleteAccountSection({ online }: { online: boolean }) {
  const formId = useId()
  const [open, setOpen] = useState(false)
  const [password, setPassword] = useState('')
  const [passwordError, setPasswordError] = useState<string | null>(null)
  const [general, setGeneral] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  function close() {
    setOpen(false)
    setPassword('')
    setPasswordError(null)
    setGeneral(null)
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setPasswordError(null)
    setGeneral(null)

    if (password === '') {
      setPasswordError('Masukkan kata sandi untuk melanjutkan.')

      return
    }

    setPending(true)

    const result = await deleteAccountAction(password)

    if (result.ok) {
      // Tombol tetap terkunci sampai dokumen dimuat ulang.
      profileNavigation.toSignIn({ accountDeleted: true })

      return
    }

    setPending(false)

    if (result.error.hasErrorCode('reauthFailed')) {
      setPasswordError(result.message)
    } else {
      setGeneral(result.message)
    }
  }

  return (
    <section
      aria-labelledby="profile-danger"
      className="flex flex-col gap-3 border-t border-red-200 pt-6"
    >
      <h2 className="text-sm font-semibold text-red-700" id="profile-danger">
        Zona berbahaya
      </h2>
      <p className="text-sm text-slate-600">
        Menghapus akun menghapus seluruh datamu secara permanen. Tindakan ini
        tidak bisa dibatalkan.
      </p>
      <Button
        disabled={!online}
        fullWidth
        variant="secondary"
        onClick={() => setOpen(true)}
      >
        Hapus akun…
      </Button>
      {online ? null : (
        <p className="text-xs text-slate-500">Hapus akun butuh internet.</p>
      )}

      <Dialog
        description="Akun dan semua datamu dihapus permanen dari server dan perangkat ini."
        dismissible={!pending}
        footer={
          <>
            <Button disabled={pending} variant="secondary" onClick={close}>
              Batal
            </Button>
            <Button
              form={formId}
              loading={pending}
              loadingText="Menghapus…"
              type="submit"
              variant="danger"
            >
              Hapus akun permanen
            </Button>
          </>
        }
        open={open}
        role="alertdialog"
        title="Hapus akun?"
        onClose={close}
      >
        <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">
          <li>Semua akun/dompet, kategori, dan catatanmu ikut terhapus.</li>
          <li>Data tidak bisa dipulihkan, tidak ada cadangan.</li>
          <li>Email dan username bisa dipakai orang lain setelahnya.</li>
        </ul>
        <form
          className="flex flex-col gap-4"
          id={formId}
          noValidate
          onSubmit={(event) => void handleSubmit(event)}
        >
          <TextField
            autoComplete="current-password"
            error={passwordError}
            label="Kata sandi"
            name="password"
            type="password"
            value={password}
            onChange={(event) => {
              setPassword(event.target.value)
              setPasswordError(null)
            }}
          />
          {general ? (
            <p className="text-sm text-red-600" role="alert">
              {general}
            </p>
          ) : null}
        </form>
      </Dialog>
    </section>
  )
}
