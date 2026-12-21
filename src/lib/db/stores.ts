import type { StoreValue } from 'idb'

import { getDb } from './database'
import type { BatasHarianDB } from './schema'

// Store cache data server (hasil GET), dikunci `id`.
export type EntityStoreName =
  'accounts' | 'categories' | 'transactions' | 'goals'

export type EntityOf<TStore extends EntityStoreName> = StoreValue<
  BatasHarianDB,
  TStore
>

export async function getAll<TStore extends EntityStoreName>(
  store: TStore,
): Promise<EntityOf<TStore>[]> {
  const db = await getDb()

  return db.getAll(store)
}

export async function put<TStore extends EntityStoreName>(
  store: TStore,
  value: EntityOf<TStore>,
) {
  const db = await getDb()

  await db.put(store, value)
}

// Menulis banyak baris dalam satu transaksi (upsert), mis. satu halaman pull.
export async function putMany<TStore extends EntityStoreName>(
  store: TStore,
  values: readonly EntityOf<TStore>[],
) {
  if (values.length === 0) return

  const db = await getDb()
  const tx = db.transaction(store, 'readwrite')

  await Promise.all([...values.map((value) => tx.store.put(value)), tx.done])
}

export async function remove(store: EntityStoreName, id: string) {
  const db = await getDb()

  await db.delete(store, id)
}

// Mengganti seluruh isi store dengan hasil GET terbaru dalam satu transaksi,
// sehingga pembaca tidak pernah melihat store yang setengah terisi.
export async function replaceAll<TStore extends EntityStoreName>(
  store: TStore,
  values: readonly EntityOf<TStore>[],
) {
  const db = await getDb()
  const tx = db.transaction(store, 'readwrite')

  await Promise.all([
    tx.store.clear(),
    ...values.map((value) => tx.store.put(value)),
    tx.done,
  ])
}

// Nilai kv tidak divalidasi: pemanggil menjamin `T` sama dengan yang ditulis.
export async function kvGet<T>(key: string): Promise<T | undefined> {
  const db = await getDb()

  return (await db.get('kv', key)) as T | undefined
}

export async function kvSet(key: string, value: unknown) {
  const db = await getDb()

  await db.put('kv', value, key)
}

export async function kvDelete(key: string) {
  const db = await getDb()

  await db.delete('kv', key)
}

// Mengosongkan semua store (data, antrean, kv termasuk pemilik dan cache sesi)
// dalam satu transaksi. Dipakai saat keluar dan hapus akun.
export async function clearAllUserData() {
  const db = await getDb()
  const storeNames = Array.from(db.objectStoreNames)
  const tx = db.transaction(storeNames, 'readwrite')

  await Promise.all([
    ...storeNames.map((name) => tx.objectStore(name).clear()),
    tx.done,
  ])
}
