import { useEffect, useState } from 'react'

import { Button, ListGroup, ListItem, StatusBadge } from '#/components/ui'
import { pageTitleClass } from '#/components/ui/cx'
import { getPinStatus, isPinSupported } from '#/lib/lock/pin'
import type { PinStatus } from '#/lib/lock/pin'

import { PinFlow } from './pin-flow'

type Load =
  | { state: 'loading' }
  | { state: 'error' }
  | { state: 'ready'; status: PinStatus }

type Notice = 'created' | 'changed'

const NOTICE_TEXT: Record<Notice, string> = {
  created: 'PIN berhasil dibuat.',
  changed: 'PIN berhasil diubah.',
}

export function SecurityPage() {
  const [load, setLoad] = useState<Load>({ state: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const [changing, setChanging] = useState(false)
  const [notice, setNotice] = useState<Notice | null>(null)
  const supported = isPinSupported()

  useEffect(() => {
    let cancelled = false

    getPinStatus().then(
      (status) => {
        if (!cancelled) setLoad({ state: 'ready', status })
      },
      () => {
        if (!cancelled) setLoad({ state: 'error' })
      },
    )

    return () => {
      cancelled = true
    }
  }, [attempt])

  function retry() {
    setLoad({ state: 'loading' })
    setAttempt((value) => value + 1)
  }

  // Percobaan PIN lama di alur ubah bisa menaikkan hitungan salah atau
  // mengunci PIN; baca ulang status agar ringkasan akurat.
  function handleCancel() {
    setChanging(false)
    setAttempt((value) => value + 1)
  }

  function handleDone(next: Notice) {
    setNotice(next)
    setChanging(false)
    // PIN baru tersimpan dengan hitungan salah 0; tak perlu membaca ulang.
    setLoad({
      state: 'ready',
      status: { configured: true, failedAttempts: 0, locked: false },
    })
  }

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 className={pageTitleClass}>Keamanan</h1>
        <p className="text-sm text-ink-muted">
          Kunci aplikasi di perangkat ini dengan PIN.
        </p>
      </header>

      {!supported ? (
        <p className="text-sm text-danger" role="alert">
          Peramban ini tidak bisa menyimpan PIN dengan aman. Buka aplikasi lewat
          alamat HTTPS.
        </p>
      ) : load.state === 'loading' ? (
        <p className="text-sm text-ink-muted" role="status">
          Memuat…
        </p>
      ) : load.state === 'error' ? (
        <div className="flex flex-col items-start gap-2">
          <p className="text-sm text-danger" role="alert">
            Pengaturan PIN gagal dibaca dari perangkat.
          </p>
          <Button variant="outline" onClick={retry}>
            Coba lagi
          </Button>
        </div>
      ) : !load.status.configured ? (
        <section aria-labelledby="pin-heading" className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <h2 className="text-lg font-normal tracking-tight" id="pin-heading">
              Buat PIN
            </h2>
            <p className="text-sm text-ink-muted">
              Aplikasi terkunci setelah 60 detik tidak dipakai atau saat kembali
              dari latar belakang. PIN hanya tersimpan di perangkat ini, tidak
              dikirim ke server.
            </p>
          </div>
          <PinFlow mode="create" onDone={() => handleDone('created')} />
        </section>
      ) : changing ? (
        <section aria-labelledby="pin-heading" className="flex flex-col gap-4">
          <h2 className="text-lg font-normal tracking-tight" id="pin-heading">
            Ubah PIN
          </h2>
          <PinFlow
            mode="change"
            onCancel={handleCancel}
            onDone={() => handleDone('changed')}
          />
        </section>
      ) : (
        <section aria-labelledby="pin-heading" className="flex flex-col gap-2">
          <h2 className="text-lg font-normal tracking-tight" id="pin-heading">
            PIN aplikasi
          </h2>
          {notice ? (
            <p role="status">
              <StatusBadge tone="good">{NOTICE_TEXT[notice]}</StatusBadge>
            </p>
          ) : null}
          {load.status.locked ? (
            <p className="text-sm text-danger" role="alert">
              PIN salah terlalu sering. Keluar lalu masuk lagi untuk memakai
              PIN.
            </p>
          ) : null}
          <ListGroup>
            <ListItem
              disabled={load.status.locked}
              subtitle="PIN 6 digit aktif di perangkat ini"
              title="Ubah PIN"
              trailing={<ChevronIcon />}
              onClick={() => {
                setNotice(null)
                setChanging(true)
              }}
            />
          </ListGroup>
        </section>
      )}
    </div>
  )
}

function ChevronIcon() {
  return (
    <svg
      aria-hidden="true"
      className="size-5 text-ink-muted"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.75"
      viewBox="0 0 24 24"
    >
      <path d="m9 6 6 6-6 6" />
    </svg>
  )
}
