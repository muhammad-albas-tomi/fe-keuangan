import { useEffect, useState } from 'react'

import { Button } from '#/components/ui'
import { cardClass, cx } from '#/components/ui/cx'
import {
  dismissInstallBanner,
  isInstallBannerDue,
  promptInstall,
  useInstallPrompt,
} from '#/lib/pwa/install-prompt'
import { isIosDevice, isStandalone } from '#/lib/pwa/platform'

const TITLE_ID = 'install-banner-title'

/**
 * Anjuran pasang aplikasi (NFR-PWA) pada kunjungan berulang. Tombol Pasang
 * bila peramban menyediakan `beforeinstallprompt`; panduan singkat di
 * iPhone/iPad; tidak tampil di peramban lain. Bagian dari alur halaman (bukan
 * melayang), jadi tidak menutupi navigasi bawah, tombol Catat, atau spanduk
 * pembaruan.
 */
export function InstallBanner() {
  const { canPrompt, installed } = useInstallPrompt()
  const [due, setDue] = useState(false)
  const [closed, setClosed] = useState(false)
  const ios = isIosDevice()

  useEffect(() => {
    let active = true

    isInstallBannerDue(new Date())
      .then((value) => active && setDue(value))
      .catch(() => undefined)

    return () => {
      active = false
    }
  }, [])

  if (!due || closed || installed || isStandalone() || (!canPrompt && !ios)) {
    return null
  }

  function close() {
    setClosed(true)
    void dismissInstallBanner().catch(() => undefined)
  }

  async function install() {
    const outcome = await promptInstall()

    // Ditolak di dialog peramban: jangan ditawarkan lagi.
    if (outcome !== 'unavailable') close()
  }

  return (
    <section
      aria-labelledby={TITLE_ID}
      className={cx(cardClass, 'mx-5 mt-4 flex flex-col gap-3 p-5')}
    >
      <div className="flex flex-col gap-1">
        <h2 className="text-base font-medium text-ink" id={TITLE_ID}>
          Pasang Batas Harian
        </h2>
        <p className="text-sm text-ink-muted">
          {canPrompt
            ? 'Buka lebih cepat dari layar utama, tetap bisa dipakai saat offline.'
            : 'Di Safari, ketuk tombol Bagikan lalu pilih "Tambah ke Layar Utama". Setelah itu buka aplikasi dari layar utama.'}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        {canPrompt ? (
          <Button onClick={() => void install()}>Pasang</Button>
        ) : null}
        <Button variant="ghost" onClick={close}>
          {canPrompt ? 'Nanti saja' : 'Mengerti'}
        </Button>
      </div>
    </section>
  )
}
