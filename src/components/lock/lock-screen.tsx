import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { useStore } from 'zustand'

import { PinPad } from '#/components/lock/pin-pad'
import { Button, ConfirmDialog } from '#/components/ui'
import { noticeClass } from '#/components/ui/cx'
import { useOnlineStatus } from '#/hooks/use-online-status'
import { signOutAction } from '#/lib/auth'
import { authStore } from '#/lib/auth/store'
import { countPending } from '#/lib/db/outbox'
import { lockNavigation } from '#/lib/lock/navigation'
import { MAX_PIN_ATTEMPTS, getPinStatus, verifyPin } from '#/lib/lock/pin'
import { lockStore } from '#/lib/lock/store'

/** Batas menunggu `POST /auth/logout` sebelum pindah ke layar masuk. */
export const FORCED_SIGN_OUT_TIMEOUT_MS = 8_000

export const PIN_LOCKED_NOTICE =
  'PIN salah terlalu sering. Kamu dikeluarkan dan perlu masuk lagi dengan kata sandi.'
const VERIFY_ERROR = 'PIN tidak bisa diperiksa di perangkat ini. Coba lagi.'
const MISSING_ERROR =
  'PIN tidak ditemukan di perangkat ini. Keluar lalu masuk lagi untuk membuat PIN.'

function remainingMessage(remaining: number, wrong: boolean) {
  return `${wrong ? 'PIN salah. ' : ''}Sisa ${remaining} percobaan.`
}

/**
 * Layar kunci (D-19, D-25: PIN saja). Menutupi seluruh aplikasi dengan latar
 * opak; gerbang tidak merender isi aplikasi sama sekali selama layar ini
 * tampil, jadi tidak ada data di DOM dan hanya satu `PinPad` yang
 * mendengarkan keyboard. Sesi di memori tidak disentuh.
 *
 * PIN benar → gerbang dibuka. Salah 5× (K-6): sesi diakhiri di server dan
 * memori, data lokal DIPERTAHANKAN, lalu ke layar masuk.
 */
export function LockScreen() {
  const titleId = useId()
  const titleRef = useRef<HTMLHeadingElement>(null)
  const endingRef = useRef(false)
  const online = useOnlineStatus()
  const readOnlySession = useStore(
    authStore,
    (state) => state.status === 'offline',
  )
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [endingSession, setEndingSession] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const [unsynced, setUnsynced] = useState(0)

  const endSessionKeepingData = useCallback(async () => {
    if (endingRef.current) return

    endingRef.current = true
    setEndingSession(true)
    setError(PIN_LOCKED_NOTICE)

    // Jaringan yang menggantung tidak boleh menahan pengguna di layar ini:
    // sesi lokal dikosongkan di `finally` `signOutAction`, dan pindah halaman
    // memuat ulang dokumen.
    await Promise.race([
      signOutAction({ keepLocalData: true }),
      new Promise((resolve) => setTimeout(resolve, FORCED_SIGN_OUT_TIMEOUT_MS)),
    ])
    lockNavigation.toSignInPinLocked()
  }, [])

  useEffect(() => {
    titleRef.current?.focus()
  }, [])

  // Cold start setelah batas tercapai (tab ditutup sebelum keluar selesai),
  // atau percobaan salah dari kunci sebelumnya.
  useEffect(() => {
    let active = true

    getPinStatus().then(
      (status) => {
        if (!active) return

        if (status.locked) {
          void endSessionKeepingData()
        } else if (status.failedAttempts > 0) {
          setError(
            remainingMessage(MAX_PIN_ATTEMPTS - status.failedAttempts, false),
          )
        }
      },
      () => undefined,
    )

    return () => {
      active = false
    }
  }, [endSessionKeepingData])

  // Catatan yang belum tersinkron hilang bersama data lokal (A-10).
  useEffect(() => {
    if (!confirmOpen) return

    let active = true

    countPending()
      .then((count) => active && setUnsynced(count))
      .catch(() => undefined)

    return () => {
      active = false
    }
  }, [confirmOpen])

  async function handleComplete(pin: string) {
    setError(null)
    setBusy(true)

    try {
      const result = await verifyPin(pin)

      if (result.ok) {
        lockStore.getState().unlock()

        return
      }

      if (result.reason === 'locked') {
        void endSessionKeepingData()
      } else if (result.reason === 'missing') {
        setError(MISSING_ERROR)
      } else if (result.remainingAttempts > 0) {
        setError(remainingMessage(result.remainingAttempts, true))
      } else {
        void endSessionKeepingData()
      }
    } catch {
      setError(VERIFY_ERROR)
    }

    setBusy(false)
  }

  async function handleSignOut() {
    setSigningOut(true)

    await signOutAction()
    lockNavigation.toSignIn()
  }

  return (
    <div
      className="fixed inset-0 z-50 overflow-y-auto bg-brand text-ink"
      data-testid="lock-screen"
    >
      <main
        aria-labelledby={titleId}
        className="mx-auto flex min-h-dvh w-full max-w-md flex-col bg-canvas px-6 pt-[max(env(safe-area-inset-top),2.5rem)] pr-[max(env(safe-area-inset-right),1.5rem)] pb-[max(env(safe-area-inset-bottom),1.5rem)] pl-[max(env(safe-area-inset-left),1.5rem)]"
      >
        <div className="flex items-center gap-2.5">
          <LogoMark />
          <p className="text-base font-medium tracking-tight text-brand">
            Batas Harian
          </p>
        </div>

        <div className="mt-10 flex flex-col items-center gap-1 text-center">
          <h1
            className="text-xl font-normal tracking-tight text-ink outline-none"
            id={titleId}
            ref={titleRef}
            tabIndex={-1}
          >
            Aplikasi terkunci
          </h1>
          <p className="text-sm text-ink-muted">
            Masukkan PIN untuk melanjutkan.
          </p>
        </div>

        {readOnlySession ? (
          <p className={`mt-6 ${noticeClass}`} role="status">
            Kamu sedang offline. Setelah PIN benar, datamu hanya bisa dibaca
            sampai tersambung lagi.
          </p>
        ) : null}

        <div className="mt-8">
          <PinPad
            disabled={busy || endingSession}
            error={error}
            label="Masukkan PIN"
            onComplete={(pin) => void handleComplete(pin)}
          />
        </div>

        <div className="mt-auto flex flex-col gap-2 pt-8">
          <Button
            disabled={!online || endingSession}
            fullWidth
            variant="outline"
            onClick={() => setConfirmOpen(true)}
          >
            Keluar
          </Button>
          {online ? null : (
            <p className="text-center text-xs text-ink-muted">
              Keluar butuh internet agar sesi di server ikut diakhiri.
            </p>
          )}
        </div>
      </main>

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
        open={confirmOpen}
        pending={signingOut}
        title="Keluar dari akun?"
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => void handleSignOut()}
      />
    </div>
  )
}

// Sama dengan `public/favicon.svg`: kotak hijau tua dengan tiga batang lime.
function LogoMark() {
  return (
    <svg aria-hidden="true" className="size-9" viewBox="0 0 100 100">
      <rect className="fill-brand" height="100" rx="22" width="100" />
      <rect
        className="fill-accent"
        height="11"
        rx="5.5"
        width="52"
        x="24"
        y="30"
      />
      <rect
        className="fill-accent"
        height="11"
        rx="5.5"
        width="38"
        x="24"
        y="44.5"
      />
      <rect
        className="fill-accent"
        height="11"
        rx="5.5"
        width="22"
        x="24"
        y="59"
      />
    </svg>
  )
}
