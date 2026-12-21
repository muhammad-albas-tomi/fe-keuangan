import type { StoreNames } from 'idb'

import type { BatasHarianDB } from './schema'

/** Store IndexedDB yang isinya berubah. `kv` mencakup cache anggaran dan kursor. */
export type DataChangedStore = StoreNames<BatasHarianDB>

export const DATA_CHANNEL_NAME = 'batas-harian:data'

export type DataChangedListener = (store: DataChangedStore) => void

// Record membuat daftar ini lengkap saat store baru ditambahkan ke skema.
const knownStores: Record<DataChangedStore, true> = {
  accounts: true,
  categories: true,
  transactions: true,
  goals: true,
  outbox: true,
  kv: true,
}

function isDataChangedStore(value: unknown): value is DataChangedStore {
  return typeof value === 'string' && Object.hasOwn(knownStores, value)
}

const listeners = new Set<DataChangedListener>()
let channel: BroadcastChannel | null | undefined

function dispatch(store: DataChangedStore) {
  // Salinan: pendengar boleh berhenti berlangganan saat dipanggil.
  for (const listener of [...listeners]) listener(store)
}

// Dibuka sekali per tab saat pertama dipakai. `BroadcastChannel` tidak
// mengirim ke instansnya sendiri, jadi dispatch di tab ini dilakukan manual.
function getChannel() {
  if (channel === undefined) {
    channel =
      typeof BroadcastChannel === 'undefined'
        ? null
        : new BroadcastChannel(DATA_CHANNEL_NAME)

    channel?.addEventListener('message', (event: MessageEvent<unknown>) => {
      if (isDataChangedStore(event.data)) dispatch(event.data)
    })
  }

  return channel
}

/**
 * Memberi tahu semua pendengar, di tab ini dan tab lain, bahwa isi `store`
 * berubah. Panggil **setelah** transaksi IndexedDB selesai agar pembaca
 * langsung melihat data baru.
 */
export function notifyDataChanged(store: DataChangedStore) {
  getChannel()?.postMessage(store)
  dispatch(store)
}

/** Berlangganan perubahan data. Mengembalikan fungsi untuk berhenti. */
export function subscribeDataChanged(listener: DataChangedListener) {
  getChannel()
  listeners.add(listener)

  return () => {
    listeners.delete(listener)
  }
}
