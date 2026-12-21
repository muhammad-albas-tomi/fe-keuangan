import type { UserDto } from '#/types/api/user'

import { getDb } from './database'
import { clearAllUserData } from './stores'

/** kv: id pengguna pemilik seluruh isi IndexedDB di perangkat ini. */
export const OWNER_KEY = 'session.owner'

/** kv: cache `UserDto` terakhir pemilik, untuk buka offline (S1-FE-12). */
export const SESSION_USER_KEY = 'session.user'

// Tanpa IndexedDB (peramban lama, mode privat tertentu) tidak ada data lokal
// yang bisa bocor atau perlu dihapus.
function hasIndexedDb() {
  return typeof indexedDB !== 'undefined'
}

/**
 * Mengikat IndexedDB ke `userId`. Jika pemilik tercatat berbeda (atau belum
 * tercatat), semua store dikosongkan lalu `userId` ditulis sebagai pemilik,
 * dalam satu transaksi. Dengan begitu pergantian pengguna di perangkat yang
 * sama tidak pernah memunculkan data pengguna sebelumnya.
 *
 * @returns `true` bila data lama dikosongkan.
 */
export async function ensureOwner(userId: string): Promise<boolean> {
  if (!hasIndexedDb()) return false

  const db = await getDb()
  const storeNames = Array.from(db.objectStoreNames)
  const tx = db.transaction(storeNames, 'readwrite')
  const kv = tx.objectStore('kv')

  if ((await kv.get(OWNER_KEY)) === userId) {
    await tx.done

    return false
  }

  await Promise.all([
    ...storeNames.map((name) => tx.objectStore(name).clear()),
    kv.put(userId, OWNER_KEY),
    tx.done,
  ])

  return true
}

/** Menyimpan `user` hanya jika ia pemilik tercatat (tidak menulis ke DB yang sudah dikosongkan). */
export async function cacheSessionUser(user: UserDto): Promise<void> {
  if (!hasIndexedDb()) return

  const db = await getDb()
  const tx = db.transaction('kv', 'readwrite')

  if ((await tx.store.get(OWNER_KEY)) === user.id) {
    await tx.store.put(user, SESSION_USER_KEY)
  }

  await tx.done
}

/** Cache profil pemilik perangkat; `undefined` bila kosong atau tidak cocok dengan pemilik. */
export async function getCachedSessionUser(): Promise<UserDto | undefined> {
  if (!hasIndexedDb()) return undefined

  const db = await getDb()
  const tx = db.transaction('kv')
  const [owner, user] = await Promise.all([
    tx.store.get(OWNER_KEY),
    tx.store.get(SESSION_USER_KEY) as Promise<UserDto | undefined>,
    tx.done,
  ])

  return user !== undefined && user.id === owner ? user : undefined
}

/** Mengosongkan semua data lokal (keluar, hapus akun). */
export async function wipeLocalData(): Promise<void> {
  if (!hasIndexedDb()) return

  await clearAllUserData()
}
