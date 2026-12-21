import type { Status } from '#/shared/budget-engine/budget-engine'

type StatusStyle = { label: string; text: string; badge: string }

// D-02: hijau aman, kuning (80%–100%) waspada, merah melewati batas.
// Warna lewat token tema; teks status tidak memakai `warn` mentah (kontras).
export const STATUS_STYLE: Record<Status, StatusStyle> = {
  green: {
    label: 'Aman',
    text: 'text-brand',
    badge: 'bg-accent-soft text-brand',
  },
  yellow: {
    label: 'Waspada',
    text: 'text-warn-ink',
    badge: 'bg-warn-soft text-warn-ink',
  },
  red: {
    label: 'Melewati batas',
    text: 'text-danger',
    badge: 'bg-danger-soft text-danger',
  },
}
