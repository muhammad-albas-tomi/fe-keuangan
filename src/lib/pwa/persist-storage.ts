export type PersistResult = 'persisted' | 'denied' | 'unsupported'

let pending: Promise<PersistResult> | null = null

// Minta penyimpanan persisten (NFR-STORE) agar peramban tidak menggusur
// IndexedDB yang berisi transaksi belum tersinkron. Hanya diminta sekali per
// muat halaman; pemanggilan berikutnya memakai hasil yang sama. Kegagalan
// Storage API dianggap 'denied' dan tidak di-cache, jadi boleh dicoba lagi.
export function requestPersistentStorage(): Promise<PersistResult> {
  pending ??= request().catch(() => {
    pending = null

    return 'denied'
  })

  return pending
}

async function request(): Promise<PersistResult> {
  const storage = navigator.storage as StorageManager | undefined

  if (!storage?.persist) return 'unsupported'
  if (await storage.persisted()) return 'persisted'

  return (await storage.persist()) ? 'persisted' : 'denied'
}
