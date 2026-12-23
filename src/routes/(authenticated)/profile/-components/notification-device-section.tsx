import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'

import { Button, StatusBadge } from '#/components/ui'
import type { StatusTone } from '#/components/ui'
import { cardClass, cx } from '#/components/ui/cx'
import { ApiError } from '#/lib/errors/api-error'
import { mapNotificationError } from '#/lib/notifications/errors'
import {
  usePushConfig,
  useSendTestNotification,
} from '#/lib/notifications/queries'
import { describeTestResult } from '#/lib/notifications/test-result'
import {
  PushSetupError,
  disablePush,
  enablePush,
  forgetPushSubscription,
  refreshPushState,
  setPushServerKey,
} from '#/lib/pwa/push'
import type { PushDeviceState, PushSetupFailure } from '#/lib/pwa/push'
import { usePushDeviceState } from '#/lib/pwa/push-status'

const TITLE_ID = 'notification-device-title'

type Busy = 'enable' | 'disable' | 'test' | 'check' | null
type Feedback = { ok: boolean; text: string } | null

const BADGES: Partial<Record<PushDeviceState, [StatusTone, string]>> = {
  active: ['good', 'Aktif'],
  inactive: ['neutral', 'Belum aktif'],
  denied: ['bad', 'Diblokir'],
  'ios-install': ['warn', 'Perlu dipasang'],
  unsupported: ['neutral', 'Tidak didukung'],
  'no-service-worker': ['warn', 'Belum siap'],
}

// `denied` dan `no-service-worker` sudah dijelaskan oleh keadaan perangkat.
const SETUP_MESSAGES: Partial<Record<PushSetupFailure, string>> = {
  dismissed:
    'Izin notifikasi belum diberikan. Tekan Aktifkan notifikasi lagi kalau ingin menerima kabar.',
  'subscribe-failed':
    'Peramban gagal menyiapkan notifikasi. Coba lagi sebentar lagi.',
  'unsubscribe-failed':
    'Notifikasi belum bisa dimatikan di peramban ini. Coba lagi.',
}

function errorText(error: unknown): string | null {
  if (error instanceof PushSetupError) {
    return SETUP_MESSAGES[error.reason] ?? null
  }

  const mapped = mapNotificationError(error)

  return mapped.form ?? Object.values(mapped)[0]
}

/** Profil > Notifikasi, "Di perangkat ini": aktifkan, matikan, dan uji. */
export function NotificationDeviceSection({ online }: { online: boolean }) {
  const state = usePushDeviceState()
  const config = usePushConfig()
  const sendTest = useSendTestNotification()
  const [busy, setBusy] = useState<Busy>(null)
  const [feedback, setFeedback] = useState<Feedback>(null)
  const vapidPublicKey = config.data?.vapidPublicKey ?? null
  const badge = BADGES[state]

  useEffect(() => {
    if (vapidPublicKey) setPushServerKey(vapidPublicKey)
  }, [vapidPublicKey])

  async function run(
    action: Exclude<Busy, null>,
    task: () => Promise<Feedback>,
  ) {
    setBusy(action)
    setFeedback(null)

    try {
      setFeedback(await task())
    } catch (error) {
      const text = errorText(error)

      setFeedback(text ? { ok: false, text } : null)
    } finally {
      setBusy(null)
    }
  }

  function enable() {
    if (busy || !vapidPublicKey) return

    // `enablePush` meminta izin peramban sebelum `await` apa pun, jadi harus
    // dipanggil di dalam klik ini (Safari menolak izin tanpa gestur).
    void run('enable', async () => {
      await enablePush(vapidPublicKey)

      return { ok: true, text: 'Notifikasi aktif di perangkat ini.' }
    })
  }

  function disable() {
    if (busy) return

    void run('disable', async () => {
      await disablePush()

      return { ok: true, text: 'Notifikasi di perangkat ini dimatikan.' }
    })
  }

  function test() {
    if (busy) return

    void run('test', async () => {
      try {
        return describeTestResult(await sendTest.mutateAsync(undefined))
      } catch (error) {
        // Server tidak mengenal perangkat ini lagi: tampilkan sebagai belum
        // aktif agar bisa diaktifkan ulang.
        if (
          error instanceof ApiError &&
          error.hasErrorCode('noPushSubscription')
        ) {
          await forgetPushSubscription().catch(() => undefined)
        }

        throw error
      }
    })
  }

  function recheck() {
    if (busy) return

    void run('check', async () => {
      await refreshPushState()

      return null
    })
  }

  const retryButton = (
    <Button
      loading={busy === 'check'}
      loadingText="Memeriksa…"
      variant="secondary"
      onClick={recheck}
    >
      Periksa lagi
    </Button>
  )

  function body(): ReactNode {
    switch (state) {
      case 'checking':
        return (
          <p className="text-sm text-ink-muted" role="status">
            Memeriksa notifikasi di perangkat ini…
          </p>
        )
      case 'unknown':
        return (
          <>
            <p className="text-sm text-ink">
              Status notifikasi di perangkat ini belum bisa dibaca.
            </p>
            {retryButton}
          </>
        )
      case 'ios-install':
        return <IosInstallGuide />
      case 'unsupported':
        return (
          <p className="text-sm text-ink">
            Peramban ini belum mendukung notifikasi. Coba buka Batas Harian di
            Chrome, Edge, Firefox, atau Safari versi terbaru.
          </p>
        )
      case 'no-service-worker':
        return (
          <>
            <p className="text-sm text-ink">
              Bagian aplikasi yang mengurus notifikasi belum siap di perangkat
              ini. Muat ulang halaman, lalu periksa lagi.
            </p>
            {retryButton}
          </>
        )
      case 'denied':
        return (
          <p className="text-sm text-ink">
            Izin notifikasi untuk Batas Harian diblokir di peramban ini. Untuk
            mengaktifkannya lagi, buka pengaturan situs (ketuk ikon di samping
            alamat situs) atau pengaturan aplikasi di perangkat, izinkan
            Notifikasi, lalu muat ulang halaman ini.
          </p>
        )
      case 'active':
        return (
          <>
            <p className="text-sm text-ink">
              Perangkat ini menerima notifikasi Batas Harian.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                disabled={!online || (busy !== null && busy !== 'test')}
                loading={busy === 'test'}
                loadingText="Mengirim…"
                variant="secondary"
                onClick={test}
              >
                Kirim notifikasi uji
              </Button>
              <Button
                disabled={!online || (busy !== null && busy !== 'disable')}
                loading={busy === 'disable'}
                loadingText="Mematikan…"
                variant="outline"
                onClick={disable}
              >
                Matikan
              </Button>
            </div>
            {online ? null : (
              <p className="text-xs text-ink-muted">
                Menguji dan mematikan notifikasi butuh internet.
              </p>
            )}
          </>
        )
      case 'inactive':
        return inactiveBody()
    }
  }

  function inactiveBody(): ReactNode {
    if (config.isError) {
      return (
        <>
          <p className="text-sm text-ink">
            Info notifikasi dari server belum bisa dimuat.
          </p>
          <Button variant="secondary" onClick={() => void config.refetch()}>
            Coba lagi
          </Button>
        </>
      )
    }

    if (config.data && vapidPublicKey === null) {
      return (
        <p className="text-sm text-ink">
          Notifikasi belum tersedia. Bagian lain aplikasi tetap bisa dipakai
          seperti biasa.
        </p>
      )
    }

    return (
      <>
        <p className="text-sm text-ink">
          Dapat kabar saat belanja hari ini mendekati batas, ringkasan malam,
          dan pengingat tagihan.
        </p>
        <Button
          disabled={!online || vapidPublicKey === null || busy !== null}
          fullWidth
          loading={busy === 'enable'}
          loadingText="Mengaktifkan…"
          onClick={enable}
        >
          Aktifkan notifikasi
        </Button>
        {online ? null : (
          <p className="text-xs text-ink-muted">
            Mengaktifkan notifikasi butuh internet.
          </p>
        )}
      </>
    )
  }

  return (
    <section aria-labelledby={TITLE_ID} className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm font-medium text-ink-muted" id={TITLE_ID}>
          Di perangkat ini
        </h2>
        {badge ? <StatusBadge tone={badge[0]}>{badge[1]}</StatusBadge> : null}
      </div>
      <div className={cx(cardClass, 'flex flex-col gap-4 p-5')}>{body()}</div>
      {feedback ? (
        <p
          className={cx('text-sm', feedback.ok ? 'text-ink' : 'text-danger')}
          role={feedback.ok ? 'status' : 'alert'}
        >
          {feedback.text}
        </p>
      ) : null}
    </section>
  )
}

/** iOS/iPadOS: Web Push hanya untuk aplikasi di layar utama (F10-4). */
function IosInstallGuide() {
  return (
    <>
      <p className="text-sm text-ink">
        Di iPhone dan iPad, notifikasi baru bisa dipakai setelah Batas Harian
        dipasang ke layar utama.
      </p>
      <ol className="list-decimal space-y-1 pl-5 text-sm text-ink">
        <li>Buka halaman ini di Safari, lalu ketuk tombol Bagikan.</li>
        <li>Pilih &quot;Tambah ke Layar Utama&quot;, lalu ketuk Tambah.</li>
        <li>
          Buka Batas Harian dari layar utama, lalu aktifkan notifikasi di sini.
        </li>
      </ol>
    </>
  )
}
