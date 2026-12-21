import { getPinStatus } from './pin'
import type { PinStatus } from './pin'
import { lockStore } from './store'

/** D-19: tidak ada aktivitas selama ini → aplikasi terkunci. */
export const IDLE_LOCK_MS = 60_000

/**
 * Membaca PIN dari IndexedDB lalu menyelaraskan `lockStore`. Tanpa PIN tidak
 * ada yang dikunci, jadi gerbang dibuka (PIN wajib dibuat lewat `/security`,
 * K-5). Dengan PIN, `locked` dibiarkan apa adanya: cold start tetap terkunci
 * dan yang sudah dibuka tidak terkunci lagi hanya karena navigasi.
 */
export async function syncPinStatus(): Promise<PinStatus> {
  const status = await getPinStatus()
  const { setPinConfigured, unlock } = lockStore.getState()

  setPinConfigured(status.configured)

  if (!status.configured) unlock()

  return status
}

/**
 * Mengunci aplikasi bila perangkat punya PIN. Dipanggil pemicu otomatis
 * (idle, background). Bila PIN sudah diketahui ada, penguncian sinkron agar
 * tidak ada bingkai yang masih memperlihatkan isi aplikasi. Bila belum
 * diketahui, status dibaca dulu. PIN yang tidak bisa dibaca dianggap ada
 * (gagal tertutup): layar kunci tampil dan `Keluar` tetap tersedia.
 */
export async function lockIfPinSet(): Promise<void> {
  const { pinConfigured, lock, setPinConfigured } = lockStore.getState()

  if (pinConfigured === true) {
    lock()

    return
  }

  try {
    const status = await getPinStatus()

    setPinConfigured(status.configured)

    if (status.configured) lock()
  } catch {
    setPinConfigured(true)
    lock()
  }
}
