// Safari dan Firefox membaca blob URL secara asinkron setelah klik; mencabutnya
// seketika bisa membatalkan unduhan (pola FileSaver.js).
export const REVOKE_DELAY_MS = 40_000

/** Memicu unduhan `blob` sebagai `filename` lewat `<a download>`. */
export function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')

  link.href = url
  link.download = filename
  link.hidden = true
  document.body.append(link)
  link.click()
  link.remove()

  setTimeout(() => URL.revokeObjectURL(url), REVOKE_DELAY_MS)
}
