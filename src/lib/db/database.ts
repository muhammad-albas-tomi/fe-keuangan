import { openDB } from 'idb'
import type { IDBPDatabase } from 'idb'

import { DB_NAME, DB_VERSION, upgradeSchema } from './schema'
import type { BatasHarianDB } from './schema'

let dbPromise: Promise<IDBPDatabase<BatasHarianDB>> | null = null

// Satu koneksi per tab, dibuka saat pertama dipakai.
export function getDb() {
  dbPromise ??= openDB<BatasHarianDB>(DB_NAME, DB_VERSION, {
    upgrade: upgradeSchema,
    // Tab lain (versi aplikasi lebih baru) ingin menaikkan versi: lepas
    // koneksi agar upgrade-nya tidak tertahan. Pemakaian berikutnya membuka
    // ulang koneksi.
    blocking: () => void closeDb(),
    // Browser menutup koneksi secara tak normal (mis. penyimpanan dihapus).
    terminated: () => {
      dbPromise = null
    },
  }).catch((error: unknown) => {
    dbPromise = null
    throw error
  })

  return dbPromise
}

export async function closeDb() {
  const pending = dbPromise
  dbPromise = null

  if (pending) {
    ;(await pending).close()
  }
}
