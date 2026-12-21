import { useEffect, useState } from 'react'

import { Button, ConfirmDialog } from '#/components/ui'
import { signOutAction } from '#/lib/auth'
import { countPending } from '#/lib/db/outbox'
import { profileNavigation } from '#/lib/profile/navigation'

export function SignOutSection({ online }: { online: boolean }) {
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState(false)
  const [unsynced, setUnsynced] = useState(0)

  // Catatan yang belum tersinkron hilang bersama data lokal (A-10): beri tahu.
  useEffect(() => {
    if (!open) return

    let active = true

    countPending()
      .then((count) => active && setUnsynced(count))
      .catch(() => undefined)

    return () => {
      active = false
    }
  }, [open])

  async function handleConfirm() {
    setPending(true)

    await signOutAction()
    // Muat ulang dokumen: state memori ikut terbuang.
    profileNavigation.toSignIn()
  }

  return (
    <section className="flex flex-col gap-3 border-t border-slate-200 pt-6">
      <h2 className="text-sm font-semibold text-slate-500">Sesi</h2>
      <Button
        disabled={!online}
        fullWidth
        variant="secondary"
        onClick={() => setOpen(true)}
      >
        Keluar
      </Button>
      {online ? null : (
        <p className="text-xs text-slate-500">
          Keluar butuh internet agar sesi di server ikut diakhiri.
        </p>
      )}
      <ConfirmDialog
        confirmLabel="Keluar"
        description={
          <>
            Data di perangkat ini ikut dihapus, termasuk PIN kunci aplikasi.
            Datamu tetap tersimpan di server dan muncul lagi saat kamu masuk.
            {unsynced > 0
              ? ` ${unsynced} catatan yang belum tersinkron akan hilang.`
              : ''}
          </>
        }
        destructive={unsynced > 0}
        open={open}
        pending={pending}
        title="Keluar dari akun?"
        onCancel={() => setOpen(false)}
        onConfirm={() => void handleConfirm()}
      />
    </section>
  )
}
