import { cx } from '#/components/ui/cx'
import { useSyncStatus } from '#/lib/sync/status'

/**
 * Penanda sinkron di kerangka aplikasi (NFR-STORE): jumlah catatan yang belum
 * sampai ke server, atau ajakan menindaklanjuti catatan yang ditolak/bentrok.
 * Tidak tampil bila semuanya sudah tersinkron.
 */
export function SyncIndicator() {
  const { pending, needsAttention } = useSyncStatus()

  if (pending === 0 && needsAttention === 0) return null

  const unsynced = pending > 0 ? `${pending} belum tersinkron` : null
  const text =
    needsAttention > 0
      ? ['Perlu tindakan', unsynced].filter(Boolean).join(' · ')
      : unsynced

  return (
    <p
      className={cx(
        'px-4 py-2 text-center text-sm',
        needsAttention > 0
          ? 'bg-warn-soft text-warn-ink'
          : 'bg-surface-muted text-ink-muted',
      )}
      data-testid="sync-indicator"
      role="status"
    >
      {text}
    </p>
  )
}
