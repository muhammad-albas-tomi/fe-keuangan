// Pemicu sinkron yang didaftarkan lapisan sinkron (`lib/sync`). Repositori
// tidak mengimpor `lib/sync` agar tidak ada ketergantungan melingkar.
let trigger: (() => void) | null = null

/** Mendaftarkan pemicu sinkron. `null` melepasnya (mis. saat unmount). */
export function setSyncTrigger(next: (() => void) | null) {
  trigger = next
}

/** Dipanggil setiap selesai menulis ke outbox. Tanpa pemicu terdaftar: tidak ada efek. */
export function requestSync() {
  trigger?.()
}
