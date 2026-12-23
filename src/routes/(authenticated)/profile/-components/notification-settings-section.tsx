import { useRef, useState } from 'react'

import { Button, EmptyState, Select } from '#/components/ui'
import { cardClass, cx } from '#/components/ui/cx'
import { mapNotificationError } from '#/lib/notifications/errors'
import {
  useNotificationSettings,
  useUpdateNotificationSettings,
} from '#/lib/notifications/queries'
import type { NotificationSettings } from '#/types/api/notifications'

import { NotificationSwitch } from './notification-switch'

const TITLE_ID = 'notification-settings-title'

type SwitchField = Exclude<keyof NotificationSettings, 'summaryHour'>

const SWITCHES: ReadonlyArray<{
  field: SwitchField
  label: string
  description: string
}> = [
  {
    field: 'limit80',
    label: 'Pemakaian 80%',
    description: 'Saat belanja hari ini mencapai 80% batas.',
  },
  {
    field: 'limit100',
    label: 'Batas terlewati',
    description: 'Saat belanja hari ini melewati batas.',
  },
  {
    field: 'dailySummary',
    label: 'Ringkasan malam',
    description: 'Rangkuman pemakaian hari itu pada jam pilihanmu.',
  },
  {
    field: 'billReminder',
    label: 'Pengingat tagihan',
    description: 'Tagihan tetap yang jatuh tempo 2 hari lagi, dikirim pagi.',
  },
]

const HOUR_OPTIONS = Array.from({ length: 24 }, (_, hour) => ({
  value: String(hour),
  label: `${String(hour).padStart(2, '0')}.00`,
}))

/**
 * Perubahan pengaturan disimpan bergiliran: satu PUT berjalan, perubahan
 * berikutnya menunggu lalu dikirim sebagai objek lengkap terbaru, jadi dua
 * perubahan cepat tidak saling menimpa. Gagal: semua perubahan yang belum
 * tersimpan kembali ke nilai server.
 */
function useSettingsDraft(server: NotificationSettings | undefined) {
  const update = useUpdateNotificationSettings()
  const [draft, setDraft] = useState<NotificationSettings | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  // Ref, bukan state: dua perubahan dalam satu tick belum melihat render baru.
  const latestRef = useRef<NotificationSettings | null>(null)
  const flushingRef = useRef(false)

  async function flush() {
    if (flushingRef.current) return

    flushingRef.current = true
    setSaving(true)

    try {
      while (latestRef.current) {
        const sending = latestRef.current

        try {
          // Hasil server menggantikan cache kueri (`onSuccess`).
          await update.mutateAsync(sending)
        } catch (cause) {
          const mapped = mapNotificationError(cause)
          const message = mapped.form ?? Object.values(mapped)[0]

          latestRef.current = null
          setDraft(null)
          setError(`${message} Pengaturan dikembalikan.`)

          return
        }

        if (latestRef.current === sending) {
          latestRef.current = null
          setDraft(null)
        }
      }
    } finally {
      flushingRef.current = false
      setSaving(false)
    }
  }

  function change(patch: Partial<NotificationSettings>) {
    const base = latestRef.current ?? server

    if (!base) return

    const next = { ...base, ...patch }

    latestRef.current = next
    setDraft(next)
    setError(null)
    void flush()
  }

  return { values: draft ?? server, change, error, saving }
}

/** Profil > Notifikasi: jenis notifikasi dan jam ringkasan (semua perangkat). */
export function NotificationSettingsSection({ online }: { online: boolean }) {
  const query = useNotificationSettings()
  const { values, change, error, saving } = useSettingsDraft(query.data)

  function content() {
    if (values) {
      return (
        <>
          <ul className={cx(cardClass, 'overflow-hidden')}>
            {SWITCHES.map(({ field, label, description }) => (
              <li className="border-b border-line last:border-b-0" key={field}>
                <NotificationSwitch
                  checked={values[field]}
                  description={description}
                  disabled={!online}
                  label={label}
                  onChange={(checked) => change({ [field]: checked })}
                />
              </li>
            ))}
          </ul>
          <Select
            disabled={!online || !values.dailySummary}
            hint="Ringkasan dikirim mulai jam ini, menurut zona waktu di profilmu."
            label="Jam ringkasan malam"
            name="summaryHour"
            options={HOUR_OPTIONS}
            value={String(values.summaryHour)}
            onChange={(event) =>
              change({ summaryHour: Number(event.target.value) })
            }
          />
          {error ? (
            <p className="text-sm text-danger" role="alert">
              {error}
            </p>
          ) : null}
          <p className="sr-only" role="status">
            {saving ? 'Menyimpan pengaturan…' : ''}
          </p>
        </>
      )
    }

    if (query.isError) {
      return (
        <EmptyState
          action={
            <Button variant="secondary" onClick={() => void query.refetch()}>
              Coba lagi
            </Button>
          }
          description="Periksa koneksi internet, lalu coba lagi."
          headingLevel={3}
          title="Pengaturan notifikasi belum bisa dimuat"
        />
      )
    }

    if (!online) {
      return (
        <p className="text-sm text-ink-muted">
          Pengaturan notifikasi tampil setelah tersambung ke internet.
        </p>
      )
    }

    return (
      <div aria-busy="true" className="flex flex-col gap-3" role="status">
        <span className="sr-only">Memuat pengaturan notifikasi…</span>
        <div className="h-64 rounded-card bg-surface-muted motion-safe:animate-pulse" />
      </div>
    )
  }

  return (
    <section aria-labelledby={TITLE_ID} className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h2 className="text-sm font-medium text-ink-muted" id={TITLE_ID}>
          Jenis notifikasi
        </h2>
        <p className="text-sm text-ink-muted">
          Berlaku untuk semua perangkat yang mengaktifkan notifikasi.
        </p>
      </div>
      {content()}
    </section>
  )
}
