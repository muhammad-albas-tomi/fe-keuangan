# Dokumentasi Teknis — fe-keuangan

Dokumen hidup. Perbarui untuk perubahan arsitektural: service worker/offline, sinkronisasi, auth flow, Web Push, pola lintas fitur.

## 1. Stack

React 19, Vite 8, TanStack Router (file-based) + Query, Zustand, Tailwind 4, Jest 30 + Testing Library, Sentry/GlitchTip. Asal: `frontend-boilerplate-tsr`.

PWA dan offline: `vite-plugin-pwa` + `workbox-window` (service worker), `idb` (IndexedDB), dan `fake-indexeddb` (dev, tes). Daftar dependensi Sprint 1 dibekukan setelah wave G1. Dependensi baru dieskalasi ke tech lead.

Tes end-to-end: `@playwright/test` (dev, hanya Chromium), lihat §9.

## 2. Konfigurasi

Lihat `.env.example`. Dev: `API_URL=http://localhost:3001/api/v1`. FE dan API wajib same-site agar cookie refresh HttpOnly terkirim (DECISIONS D-18), origin FE wajib ada di `CORS_ORIGINS` API, dan `connect-src` di `CSP_HEADER` wajib memuat origin API. Tidak ada env nama cookie auth: FE tidak membaca atau menulis cookie apa pun.

## 3. Autentikasi

Sesi mengikuti D-18 (token di memori + cookie refresh HttpOnly). Masuk memakai email **atau** username (D-25). Tanpa Google Sign-In dan passkey (D-25). Tidak ada kunci aplikasi/PIN (D-26): keamanan perangkat mengandalkan kunci layar OS.

### 3.1 Penyimpanan token

- **Access token** (TTL 900 detik) hanya ada di store zustand `authStore` (`src/lib/auth/store.ts`) yang **tidak dipersist**: `{ accessToken, expiresAt, user, status }`. Reload tab = token hilang, lalu dipulihkan lewat refresh.
  - `expiresAt` (epoch ms) dihitung dari `expiresIn` respons. FE **tidak** men-decode JWT.
  - `status`: `unknown` (belum dicek sejak dibuka) → `authenticated` | `anonymous` (refresh ditolak atau sudah keluar) | `offline` (API tidak terjangkau; `user` dipertahankan, atau dipasang dari cache perangkat saat buka offline, §3.9).
- **Refresh token** hanya di cookie `refresh_token` (`HttpOnly; Secure; SameSite=Strict; Path=/api/v1/auth`) yang di-set API. JS tidak bisa membacanya.
- Cookie JS bawaan boilerplate (`cookies.ts`, `jwt.ts`, `config/auth.ts`, env `AUTH_COOKIES_NAME`) sudah dihapus. Token **tidak pernah** ditulis ke cookie, `localStorage`, `sessionStorage`, atau IndexedDB (dibuktikan tes `test/lib/auth/auth-actions.test.ts`). CI: `grep -r "document.cookie" src` harus kosong.
- Komponen membaca sesi lewat `useAuth(selector)` (`src/lib/auth/context.tsx`, butuh `AuthProvider` di `main.tsx`). Kode non-React memakai `authStore.getState()`.

### 3.2 Aksi (`src/lib/auth/index.ts`)

- `authHttp`: instance axios khusus `/auth/*` dengan `withCredentials: true` agar cookie refresh dikirim dan diterima. Sengaja **tanpa** interceptor, jadi 401 dari endpoint auth tidak memicu refresh berantai.
- `registerAction({ email, username, password, name })` → `POST /auth/register`. `loginAction({ identifier, password })` → `POST /auth/login`. Keduanya memasang sesi lewat `establishSession` dan mengembalikan `ActionResult<UserDto>`:
  - `{ ok: true, data: user }`
  - `{ ok: false, message, error: ApiError }`. `message` = pesan terlokalisasi semua error, digabung spasi (mis. `emailTaken` dan `usernameTaken` sekaligus menghasilkan dua pesan). Error per field diambil dari `error` (`getErrorsByField`, `hasErrorCode`). Tanpa respons → `NETWORK_ERROR_MESSAGE`. Error non-axios (bug) dilempar, tidak ditelan.
  - Throttle 429 `tooManyRequests` (API: `THROTTLE_AUTH_LIMIT` per menit per IP, ditambah per akun untuk rute ber-Bearer) dijawab register/login, hapus akun (`DELETE /me`), `POST /me/notifications/test`, dan `GET /exports/transactions.csv` (ekspor juga 429 bila sudah ada ekspor berjalan).
- `establishSession(session)` mengikat data lokal ke pemilik sesi (`ensureOwner`, cache `session.user`, §3.8), memasang `AuthSessionDto` ke store, dan menyiarkannya ke tab lain (§3.4). Dipakai `registerAction`, `loginAction`, dan refresh.
- `refreshSession()` → `POST /auth/refresh` tanpa body. Mengembalikan `'authenticated' | 'anonymous' | 'offline'`:
  - 200 → sesi dipasang.
  - 401 (`refreshTokenInvalid`, `refreshTokenReused`) atau 403 (`originNotAllowed`) → sesi dikosongkan, `anonymous`.
  - Tanpa respons atau 5xx → `markOffline()` (token dibuang, `user` dipertahankan), `offline`.
- `signOutAction()` menunggu refresh yang sedang berjalan (agar sesi tidak terpasang lagi), memanggil `POST /auth/logout` di bawah lock yang sama, lalu **selalu** mengosongkan sesi lokal (cache query ikut kosong) walau request gagal, dan menyiarkan `signed-out` ke tab lain. Data lokal ikut dihapus (`wipeLocalData` → `clearAllUserData`, semua store termasuk kv: pemilik dan cache profil, A-10). Kegagalan penghapusan lokal ditelan, karena `ensureOwner` pada masuk berikutnya tetap membersihkan data pengguna lain.
  - Antrean belum tersinkron ikut hilang; Profil memperingatkan jumlahnya (`countPending`) sebelum keluar.
  - Keluar dari UI **butuh internet** (tombol nonaktif saat offline) agar cookie refresh benar-benar dicabut. Bila request logout gagal (server tak terjangkau), cookie baru kedaluwarsa sendiri dan membuka aplikasi online berikutnya memulihkan sesi.
- `deleteAccountAction(password)` → `DELETE /me` (D-20):
  - Memakai `authHttp` + header `Authorization` manual, bukan `api`: (1) browser hanya menerapkan `Set-Cookie` penghapus cookie refresh pada request `withCredentials`, (2) interceptor `api` menganggap setiap 401 sebagai token kedaluwarsa, padahal `reauthFailed` (sandi salah) juga 401, sehingga sandi salah terkirim dua kali dan melipatgandakan hitungan throttle.
  - Sebelum mengirim, sesi dipastikan segar (`expiresAt` > 30 detik, kalau tidak `refreshSession`). 401 selain `reauthFailed` → refresh satu kali lalu ulangi satu kali.
  - Sukses (204): store `anonymous`, broadcast `signed-out`, `wipeLocalData()`. Gagal: `ActionResult` dengan `message` dan `error` (`reauthFailed` → field sandi, lainnya → pesan umum). Offline atau sesi berakhir saat refresh → `ok: false` tanpa menghapus apa pun.
- `updateSessionUser(user)`: hasil `GET/PATCH /me` ke store, cache offline, dan tab lain (pesan `{type:'user'}`; tidak menaikkan versi sesi sehingga tidak mengganggu dedup refresh). Diabaikan bila bukan pengguna sesi atau tidak berubah. "Berubah" dibandingkan per **nilai** (rekursif, key hilang = `undefined`), bukan referensi, karena `pendingTimezone` berupa objek: respons `/me` yang sama tidak menulis store, cache, maupun siaran.
- **`pendingTimezone` di sesi (D-06, Sprint 3):** respons sesi auth (login/daftar/refresh) tidak memuat `pendingTimezone` (key tidak ada = _tidak diketahui_; `null` = _tidak ada pending_), hanya `GET/PATCH /me`. `establishSession` dan `updateSessionUser` mempertahankan nilai yang diketahui untuk pengguna yang sama, dari store (rotasi token) atau, saat aplikasi dibuka, dari cache kv `session.user`; tanpa itu catatan "berlaku mulai" dan pemicu muat ulang (§7.8) hilang setiap refresh. Pending yang zonanya sudah sama dengan zona sesi dianggap sudah diterapkan → `null`.

### 3.3 Refresh: single-flight dan lintas tab

Kontrak BE: dua `POST /auth/refresh` serentak dengan cookie yang sama dianggap **reuse**. Seluruh family token dicabut (401 `refreshTokenReused`) dan pengguna ter-logout di semua perangkat. Karena itu:

1. **Dalam tab:** pemanggil bersamaan berbagi satu promise (`inflightRefresh`). Dua 401 bersamaan → satu request refresh.
2. **Lintas tab:** request refresh dan logout dijalankan di bawah Web Lock `batas-harian:auth-refresh` (`navigator.locks.request`). Tab berikutnya baru mengirim setelah tab sebelumnya menerima cookie hasil rotasi. Tanpa Web Locks (browser lama) hanya single-flight per tab.
3. **Cek ulang setelah lock:** `refreshSession` mencatat versi sesi kiriman tab lain sebelum meminta lock. Bila versi berubah selama menunggu dan status sudah `authenticated` atau `anonymous`, hasil tab lain dipakai tanpa memanggil API. Bila pesan kanal datang terlambat, refresh tetap aman karena cookie yang dikirim sudah cookie terbaru; yang hilang hanya penghematan satu rotasi.

### 3.4 Sinkron sesi antar-tab (`BroadcastChannel`)

- Kanal `batas-harian:auth` (memori, same-origin, tidak dipersist). Pesan `{ type: 'session', session, issuedAt }` dikirim `establishSession`. Pesan `{ type: 'signed-out' }` dikirim `signOutAction`.
- Tab penerima memasang sesi yang sama (dengan `expiresAt` yang sama) atau mengosongkan sesinya. Access token ikut terkirim ke tab lain di origin yang sama. Ini tidak menambah permukaan serangan karena skrip di origin yang sama sudah bisa membaca memori aplikasi.
- Tanpa `BroadcastChannel`, setiap tab memulihkan sesinya sendiri lewat refresh (tetap diserialkan oleh lock).

### 3.5 Interceptor `api` (`src/lib/axios/index.ts`)

- Request: menyuntikkan `Authorization: Bearer <accessToken>` dari store bila ada.
- Respons 401, sekali per request (`_retry`):
  1. Jika token di store sudah berbeda dari yang dikirim (refresh lain selesai lebih dulu), request langsung diulang.
  2. Selain itu `await refreshSession()` (single-flight). Jika `authenticated`, request diulang dengan token baru.
  3. Jika gagal: store dikosongkan, cache query ikut kosong, lalu `navigation.toSignIn` memuat ulang ke `/sign-in?redirect=<path saat ini>` (ditolak) atau `/sign-in?offline=1` (jaringan). Error asli diteruskan sebagai `ApiError`.
- Error lain diteruskan sebagai `ApiError` tanpa refresh.
- **Cache query** (`src/lib/query/index.ts`) berlangganan `authStore`: saat `user` berubah dari ada menjadi kosong atau pengguna lain, `queryClient.clear()` dipanggil. Keluar, sesi kedaluwarsa, sesi ditolak, dan pergantian pengguna otomatis membuang data server pengguna sebelumnya. `markOffline` mempertahankan `user`, jadi cache tetap ada saat offline.

### 3.6 Guard rute

- `(authenticated)/route.tsx` `beforeLoad`:
  - `authenticated` → lanjut.
  - `unknown` atau `offline` → `await refreshSession()`. Ini juga pemulihan sesi saat aplikasi dibuka (D-18).
  - `anonymous` (sudah keluar atau refresh ditolak) → langsung ke `/sign-in` tanpa refresh.
  - Hasil `anonymous` → `redirect('/sign-in', { redirect: location.href })`. Hasil `offline` → buka offline bila profil cache ada (§3.9), selain itu `redirect('/sign-in', { offline: 1 })`.
- `(auth)/route.tsx` `beforeLoad`: status `unknown` → refresh dulu. Jika `authenticated`, diarahkan ke `/`, jadi pengguna dengan cookie refresh valid tidak perlu masuk lagi.
- `/sign-in` `validateSearch`: `redirect` hanya diterima bila path internal (`/…`, bukan `//…` atau `/\…`) untuk mencegah open redirect. `offline=1` menampilkan `NETWORK_ERROR_MESSAGE`. Form masuk memakai satu field "Email atau username" (`identifier`); layarnya dijelaskan di §7.4.

### 3.7 Batasan yang diketahui

- Setelah keluar, tab lain tanpa `BroadcastChannel` masih memegang access token di memori sampai kedaluwarsa (≤ 15 menit) atau sampai 401 berikutnya. Access token JWT tidak dicabut di server.
- `/sign-in` setelah `navigation.toSignIn` dimuat ulang, jadi status kembali `unknown` dan guard `(auth)` memanggil refresh sekali lagi (ditolak lagi, lalu form tampil).

### 3.8 Pengikatan data lokal ke pemilik sesi (`src/lib/db/owner.ts`)

- **Masalah:** IndexedDB (cache akun/kategori, antrean sinkron, cache profil) tidak ikut hilang saat sesi berakhir. Pengguna lain yang masuk di perangkat yang sama tidak boleh melihatnya.
- **Mekanisme:** `kv['session.owner']` berisi id pemilik seluruh isi DB. `establishSession` (login, daftar, refresh) memanggil `ensureOwner(user.id)` **sebelum** sesi dipasang ke store:
  - pemilik sama → tidak ada yang berubah (data dan antrean dipertahankan);
  - pemilik berbeda **atau belum tercatat** → semua store dikosongkan dan pemilik baru ditulis, dalam **satu transaksi** (tanpa jendela data setengah terhapus, aman antar-tab).
- Setelah itu `cacheSessionUser(user)` menyimpan `UserDto` di `kv['session.user']` untuk buka offline (§3.9). Penulisan hanya bila `user.id` = pemilik tercatat; `getCachedSessionUser()` mengembalikan `undefined` bila id cache tidak sama dengan pemilik.
- **Gagal tertutup:** bila pengikatan gagal (IndexedDB error), `establishSession` melempar dan sesi tidak dipasang. `loginAction`/`registerAction` melaporkan `LOCAL_DATA_ERROR_MESSAGE`. Tanpa IndexedDB sama sekali (`indexedDB` tidak ada) tidak ada data lokal yang perlu diikat, jadi dilewati.
- **Serialisasi lintas tab:** `loginAction`/`registerAction` menjalankan `POST` + `establishSession` di bawah Web Lock yang sama dengan refresh dan logout (`AUTH_LOCK_NAME`; tanpa Web Locks tetap berjalan tanpa serialisasi). Tidak ada lock bersarang: `establishSession` tidak me-refresh, dan `performRefresh` memanggilnya dari dalam lock miliknya sendiri. Dua tab yang masuk sebagai pengguna berbeda hampir bersamaan jadi bergiliran: pemegang lock **terakhir** menjadi pemilik DB (data pengguna sebelumnya dikosongkan) dan sesinya disiarkan lewat BroadcastChannel, jadi tab yang kalah ikut memakai sesi pemilik tercatat.
- Cache query (TanStack) dikosongkan otomatis oleh `#/lib/query` saat id pengguna di store berubah atau menjadi kosong (§3.5).

### 3.9 Buka offline dan pemulihan sesi (D-18)

Tidak ada gerbang kunci di aplikasi (D-26); data lokal dan access token di memori tidak dienkripsi dan perlindungan perangkat bergantung pada kunci layar OS.

- **Buka offline:** `refreshSession()` → `offline` (tanpa respons atau 5xx) **dan** `getCachedSessionUser()` ada (`openOffline`, `src/lib/auth/offline.ts`) → profil dipasang ke store (`restoreOfflineUser`, status tetap `offline`, tanpa access token) dan aplikasi terbuka **baca-saja** dari IndexedDB; mutasi dinonaktifkan di layar (A-11). Tanpa profil cache (atau penyimpanan tak terbaca) → `/sign-in?offline=1`.
- Sinkron (`createSyncRunner`) menunggu `status === 'authenticated'`, jadi ditahan selama `offline`.
- `useSessionRecovery()` (`src/lib/auth/recovery.ts`, dipasang di layout `(authenticated)`): selama `offline`, event `online` memicu `refreshSession()`. `authenticated` → lanjut normal; `anonymous` → `/sign-in?redirect=`; masih gagal → tetap baca-saja. Guard rute juga mencoba refresh lagi pada setiap navigasi selama `offline`.
- **Tes:** `test/routes/routes.test.tsx` (guard, buka offline), `test/lib/auth/offline.test.ts`, `test/lib/auth/recovery.test.tsx`.

## 4. PWA & offline

### 4.1 Service worker (`vite-plugin-pwa`, strategi `generateSW`)

- Konfigurasi ada di `vite.config.ts` (`VitePWA`). SW hanya dibangun di `pnpm build`. Cek PWA dan offline lewat `pnpm build && pnpm preview`, bukan `pnpm dev`.
- **`registerType: 'prompt'` (A-8).** SW baru menunggu dalam status `waiting` sampai pengguna menekan "Muat ulang" di `PwaUpdatePrompt` (`src/components/pwa/pwa-update-prompt.tsx`, dirender di `__root`). Dengan begitu pembaruan tidak memotong isian yang sedang diketik. Tombol "Nanti" menunda; versi baru aktif setelah semua tab ditutup. Setelah instalasi pertama, prompt yang sama menampilkan "Aplikasi siap dipakai saat offline."
- **Registrasi** lewat `useRegisterSW` dari `virtual:pwa-register/react` (`injectRegister: null`, tanpa skrip registrasi tambahan). Kegagalan registrasi dikirim ke Sentry/GlitchTip (`captureException`).
- **Precache = app shell saja.** `globPatterns: **/*.{js,css,html,svg,png}` dan manifest. Navigasi offline dijawab `/index.html` (`navigateFallback`).
- **`/api` tidak pernah di-cache.** Tidak ada `runtimeCaching`, sehingga SW tidak menyimpan respons API apa pun (data pribadi). `navigateFallbackDenylist: [/^\/api\//]` mencegah navigasi ke `/api/...` dijawab `index.html`. Data offline pengguna disimpan di IndexedDB (§4.6), bukan di Cache Storage. **Jangan** menambahkan `runtimeCaching` untuk `/api`.
- `cleanupOutdatedCaches: true` membersihkan precache versi lama setelah SW baru aktif.
- **Penangan Web Push (F10-2, K-S4-2a): `workbox.importScripts: ['push-handler.js']`.** `sw.js` hasil `generateSW` memanggil `importScripts("push-handler.js")`; berkasnya statis di `public/push-handler.js`, disalin Vite ke akar `dist/` (ikut precache). Dipilih ketimbang `injectManifest` agar strategi precache, `navigateFallback`, dan alur pembaruan `prompt` (A-8) tidak disentuh. Berkas yang hilang atau melempar saat dimuat membuat instalasi SW gagal (offline ikut mati), jadi `test/pwa/vite-config.test.ts` memastikan setiap entri `importScripts` ada di `public/`.
  - Skrip klasik (tanpa modul/TS/bundler) di `ServiceWorkerGlobalScope`, dibungkus IIFE karena berbagi cakupan global dengan `sw.js`. Tidak menyimpan dan tidak mengirim apa pun ke jaringan.
  - `push`: `event.data.json()` dibaca dalam try/catch sebagai `PushPayload` (kontrak sprint4 §2.1). Muatan kosong, bukan JSON, bukan objek, atau tanpa `title`/`body` teks → notifikasi generik "Batas Harian" (Chrome mewajibkan notifikasi untuk setiap push). `showNotification(title, { body, tag?, icon, badge, data: { url } })`, ikon dan badge `/icons/icon-192.png`, di dalam `event.waitUntil`.
  - `notificationclick`: notifikasi ditutup; `data.url` hanya diterima bila path sesama origin (diawali satu `/`, bukan `//`, tanpa `\` atau karakter kontrol yang diubah pengurai URL menjadi `//`, dan origin hasil resolusi = origin SW); selain itu `/`. Jendela aplikasi yang ada (`clients.matchAll({ type: 'window', includeUncontrolled: true })`, utamakan yang fokus): sudah di URL tujuan → hanya `focus`; selain itu `navigate` dulu lalu `focus` (fokus yang gagal diabaikan, `navigate` yang menghasilkan `null` memfokuskan jendela asal). Tanpa jendela, atau `navigate` ditolak (jendela belum dikendalikan SW: kunjungan pertama, karena tidak ada `clientsClaim`) → `clients.openWindow`. Urutan ini wajib: satu `notificationclick` hanya memberi satu izin interaksi jendela (Chromium, ±10 detik) dan `focus()` maupun `openWindow()` memakainya, jadi `focus()` sebelum `navigate()` membuat `openWindow()` cadangan ditolak (`InvalidAccessError`).
  - Tes: `test/pwa/push-handler.test.ts` menjalankan berkas di konteks `vm` dengan `self` palsu (tanpa `fetch`). Klien palsunya meniru Chromium: satu izin interaksi per ketukan yang dipakai `focus`/`openWindow`, dan `navigate` ditolak untuk jendela yang belum dikendalikan SW. Jalur jendela belum terkendali tidak bisa diuji e2e (`notificationclick` buatan skrip tidak mendapat izin interaksi), jadi hanya manual (M-1).
  - Deploy: revisi `push-handler.js` tercantum di precache `sw.js`, jadi perubahan berkas menghasilkan `sw.js` baru dan memicu pembaruan SW. Namun dengan `updateViaCache: 'imports'` bawaan, skrip impor boleh diambil dari cache HTTP, jadi nginx memberi `/push-handler.js` `Cache-Control: no-cache` seperti `/sw.js` (§4.5).
  - ESLint: `public/**` ada di `ignores` (`eslint.config.js`) karena typed linting tanstackConfig butuh berkas di `tsconfig`; berkas dijaga tes Jest.
- **Jest:** `virtual:pwa-register/react` hanya ada saat build Vite. `jest.config.js` memetakannya ke `test/mocks/pwa-register.ts`. Tes mengatur status awal lewat `pwaRegisterMock` (`needRefresh`, `offlineReady`, `updateServiceWorker`, `options`) dan memanggil `pwaRegisterMock.reset()` di `beforeEach`.

### 4.2 Manifest, ikon, shortcut

- Manifest dibangkitkan plugin menjadi `/manifest.webmanifest`, dan `<link rel="manifest">` disuntikkan otomatis ke `index.html`.
  - `name`/`short_name` "Batas Harian" (A-9), `lang: 'id'`, `display: 'standalone'`, `orientation: 'portrait'`, `start_url`/`scope`/`id` = `/`.
  - `theme_color` `#1c4a18` (= token `brand`) dan `background_color` `#f6f9ee` (= token `canvas`). Warna tema juga tertulis di `<meta name="theme-color">` di `index.html` dan `THEME_COLOR` di `vite.config.ts`. Jika token berubah, ubah ketiganya.
- **Ikon (tiga batang lime di atas hijau tua `#1c4a18`, dirender dari SVG ke PNG; ulangi bila warna merek berubah):**
  - `public/icons/icon-192.png`, `icon-512.png` (`purpose: any`, sudut membulat)
  - `public/icons/icon-maskable-512.png` (`purpose: maskable`, latar penuh, glyph di zona aman 80%)
  - `public/apple-touch-icon-180x180.png` (latar penuh tanpa transparansi, untuk iOS)
  - `public/favicon.svg`
  - `public/icons/shortcut-catat-96.png` (ikon shortcut)
- **Shortcut (F05-7):** `{ name: 'Catat pengeluaran', short_name: 'Catat', url: '/?aksi=catat' }`. Beranda membuka form catat dari `?aksi=catat` (§7.5), juga saat offline.
- **`index.html`:** `lang="id"`, judul "Batas Harian", `viewport-fit=cover` (mengaktifkan `env(safe-area-inset-*)` di `AppShell`), `theme-color`, `apple-touch-icon`, serta meta `apple-mobile-web-app-*` dan `mobile-web-app-capable`.
- Spanduk "pasang aplikasi": §4.13.

### 4.3 Penyimpanan persisten (NFR-STORE)

- `requestPersistentStorage()` (`src/lib/pwa/persist-storage.ts`) memanggil `navigator.storage.persist()` agar peramban tidak menggusur IndexedDB yang berisi transaksi belum tersinkron.
  - Fungsi ini dipanggil `AppShell` saat mount, dan hanya diminta **sekali per muat halaman**: hasilnya di-memo, jadi remount atau StrictMode tidak meminta ulang.
  - Hasilnya `'persisted' | 'denied' | 'unsupported'`. Bila penyimpanan sudah persisten, `persist()` tidak dipanggil lagi.
  - Bila `persist()` atau `persisted()` reject, hasilnya `'denied'` tanpa melempar, dan kegagalan itu tidak di-memo sehingga pemanggilan berikutnya mencoba lagi.
  - Di Sprint 1 hasilnya belum ditampilkan. Penanda "belum tersinkron" (PRD §risiko) menyusul bersama F05.

### 4.4 Indikator offline

- `useOnlineStatus()` (`src/hooks/use-online-status.ts`) membaca `navigator.onLine` lewat `useSyncExternalStore` dan event `online`/`offline`. Nilai `false` pasti berarti offline. Nilai `true` belum menjamin API terjangkau.
- `OfflineBanner` (`src/components/pwa/offline-banner.tsx`, `role="status"`) tampil sticky di atas kolom `AppShell` saat offline.

### 4.5 Deploy (nginx)

- `/sw.js` dan `/manifest.webmanifest` dikirim dengan `Cache-Control: no-cache` agar pembaruan SW dan manifest selalu terdeteksi. Nama kedua file tetap, beda dengan `/assets/*` yang ber-hash dan di-cache 1 tahun.
- Manifest dipaksa `Content-Type: application/manifest+json`.
- `index.html` tetap `no-store`. File `workbox-<hash>.js` di root mengikuti `location /` biasa.
- CSP `default-src 'self'` sudah mencakup SW, manifest, dan ikon (semuanya same-origin).

### 4.6 IndexedDB (`src/lib/db/`)

- **DB `batas-harian` v2** (`schema.ts`). Satu pemilik skema per sprint, supaya subtask paralel tidak saling menaikkan versi.
  - v1 (Sprint 1):
    - `accounts` (keyPath `id`, isi `AccountDto`)
    - `categories` (keyPath `id`, index `kind`, isi `CategoryDto`)
    - `outbox` (keyPath `clientId`, index `status` dan `createdAt`)
    - `kv` (key di luar nilai, nilai bebas, mis. `session.owner`, `session.user`)
  - v2 (Sprint 2, blok `if (oldVersion < 2)`, data v1 tidak disentuh):
    - `transactions` (keyPath `id`, isi `TransactionDto` termasuk tombstone, index `occurredOn`, `accountId`, `toAccountId`, `categoryId`). Baris dengan `toAccountId`/`categoryId` null tidak masuk index terkait (perilaku IndexedDB).
    - `goals` (keyPath `id`, isi `GoalDto`).
  - Kunci `kv` baru (konstanta di `schema.ts`):

    | Kunci                             | Isi                                                             |
    | --------------------------------- | --------------------------------------------------------------- |
    | `budget.current`                  | `BudgetDto` periode berjalan terakhir (cache baca-saja, A-14)   |
    | `sync.transactions.cursor`        | `SyncPullMeta.nextCursor` terakhir (opak)                       |
    | `sync.transactions.initialPulled` | `true` setelah pull awal selesai sampai `hasMore: false`        |
    | `onboarding.dismissed`            | `true` bila pengguna menutup onboarding di perangkat ini (A-29) |

  - Kunci `kv` Sprint 3 (konstanta di `schema.ts`, tanpa menaikkan `DB_VERSION`; store `kv` sudah ada sejak v1):

    | Kunci               | Konstanta                | Isi                                                                 |
    | ------------------- | ------------------------ | ------------------------------------------------------------------- |
    | `recurring.list`    | `RECURRING_LIST_KEY`     | `RecurringRuleDto[]` terakhir dari server (cache baca-saja, A-S3-4) |
    | `dailyLimit.server` | `DAILY_LIMIT_SERVER_KEY` | `DailyLimitDto` terakhir dari `GET /daily-limit` (cache baca-saja)  |

  - Kunci `kv` Sprint 4 (tanpa menaikkan `DB_VERSION`). Seperti kunci lain, ikut terhapus `clearAllUserData()` saat keluar:

    | Kunci                  | Konstanta                   | Isi                                                                                   |
    | ---------------------- | --------------------------- | ------------------------------------------------------------------------------------- |
    | `pwa.installDismissed` | `PWA_INSTALL_DISMISSED_KEY` | `true` bila pengguna menutup spanduk "pasang aplikasi" di perangkat ini (NFR-PWA)     |
    | `pwa.firstVisitOn`     | `PWA_FIRST_VISIT_KEY`       | `LocalDate` kunjungan pertama; spanduk pasang hanya tampil pada hari lokal sesudahnya |
    | `push.endpoint`        | `PUSH_ENDPOINT_KEY`         | Endpoint Web Push yang didaftarkan akun pemilik dari perangkat ini (§4.12)            |

  - Perubahan skema berikutnya: naikkan `DB_VERSION` dan tambahkan blok `if (oldVersion < N)` di `upgradeSchema`. Jangan mengubah blok lama.
- **Koneksi** (`database.ts`): `getDb()` membuka satu koneksi per tab secara lazy. Saat tab lain menaikkan versi (`blocking`), koneksi dilepas. Saat koneksi ditutup paksa oleh browser (`terminated`), koneksi dibuka ulang di pemakaian berikutnya. Kegagalan buka tidak di-cache. `closeDb()` menutup koneksi.
- **API store** (`stores.ts`):
  - `getAll/put/putMany/remove/replaceAll(store, …)` untuk `accounts`, `categories`, `transactions`, `goals`. `replaceAll` mengganti seluruh isi dalam satu transaksi (cache hasil GET). `putMany` meng-upsert banyak baris dalam satu transaksi (satu halaman pull).
  - `kvGet<T>/kvSet/kvDelete`. Nilai tidak divalidasi; pemanggil menjamin tipenya.
  - `clearAllUserData()` mengosongkan **semua** store, termasuk outbox dan kv (pemilik, cache sesi), dalam satu transaksi. Dipakai saat keluar dan hapus akun. `ensureOwner` memakai daftar store yang ada di DB, jadi store baru ikut terhapus.
- **Notifikasi perubahan** (`changes.ts`): `notifyDataChanged(store)` dan `subscribeDataChanged(listener)` (mengembalikan fungsi berhenti).
  - `store` = nama store IndexedDB mana pun (`accounts`, `categories`, `transactions`, `goals`, `outbox`, `kv`).
  - Pendengar di tab yang sama dipanggil sinkron. Tab lain diberi tahu lewat `BroadcastChannel('batas-harian:data')`. Pesan dengan isi bukan nama store diabaikan. Tanpa `BroadcastChannel`, notifikasi hanya berlaku di tab sendiri.
  - Penulis memanggil `notifyDataChanged` **setelah** transaksi IndexedDB selesai. Fungsi di `stores.ts` dan `outbox.ts` tidak memanggilnya sendiri.

### 4.7 Antrean sinkron (D-17, `src/lib/db/outbox.ts`)

- Operasi: `{ clientId, entity, id, baseVersion, data | deleted: true, status, attempts, lastError, createdAt }`.
  - `data` bertipe `TransactionInput` (keadaan penuh, bukan patch).
  - `clientId` = `crypto.randomUUID()` per operasi (kunci dedup `duplicate` di server).
  - `baseVersion` = versi server yang diedit, `null` untuk operasi buat baru.
  - `createdAt` (ISO) naik ketat per DB, sehingga urutan kirim = urutan antre, termasuk pada milidetik yang sama atau saat jam perangkat mundur.
- Status: `pending → sending → created | updated | deleted | duplicate | conflict | rejected`. Push yang gagal mengembalikan operasi ke `pending` dengan `lastError`.
- Fungsi runner: `enqueue`, `listPending(limit?)` (FIFO), `countPending()` (= `pending` + `sending`, untuk penanda "belum tersinkron"), `markSending` (klaim, `attempts + 1`), `markResult`, `markFailed`, `requeueSending` (operasi `sending` yatim dari tab yang tertutup).
- Fungsi untuk penggabungan dan penutupan (Sprint 2). Masing-masing satu transaksi IndexedDB:
  - `listOpen()`: operasi `pending` + `sending`, terlama dulu (bahan overlay).
  - `findOpenByEntityId(id)`: operasi terbuka **terbaru** untuk `id`, atau `undefined`. Operasi yang sudah dibalas tidak dihitung.
  - `replacePendingData(clientId, data)`: mengganti `data` operasi `pending` (tipe operasi tetap). Mengembalikan operasi baru, atau `null` bila sudah bukan `pending` atau berupa hapus (pemanggil mengantre update baru).
  - `removePending(clientId)`: membuang operasi `pending`. `false` bila sudah bukan `pending`.
  - `pruneAcknowledged()`: membuang `created`/`updated`/`deleted`/`duplicate`, mengembalikan jumlahnya.
  - `listNeedsAttention()`: `conflict` dan `rejected`, terlama dulu.
  - `dismiss(clientId)`: membuang operasi `conflict`/`rejected` yang sudah dilihat pengguna. `false` untuk status lain.
- `conflict` dan `rejected` disimpan sampai pengguna menutupnya (`dismiss`). Aturan penggabungan klien dan alur UI ada di sprint2-breakdown §3.4.
- Pemanggil `markResult`: runner (§4.8) memanggil `pruneAcknowledged()` dan `notifyDataChanged('outbox')` setelahnya; operasi yang sudah dikonfirmasi tidak menumpuk di outbox.

### 4.8 Runner sinkron (`src/lib/sync/runner.ts`)

- `createSyncRunner({ push, pull?, isOnline, isAuthenticated, baseDelayMs?, maxDelayMs?, batchSize? })` → `{ run, start, stop, getRetryDelay }`. Runner tidak tahu API: `push(operations)` mengirim batch dan mengembalikan `{ clientId, status, error? }[]` (melempar bila request gagal), `pull()` menarik perubahan server (melempar bila gagal). Transport transaksi ada di §4.9.
  - `start()` memasang pemicu `online` dan `visibilitychange` (saat `visible`), lalu menjalankan sekali. `stop()` melepas pemicu dan membatalkan retry. `run()` adalah pemicu manual dan tidak pernah reject.
- Hanya berjalan bila `isAuthenticated() && isOnline()` (D-18: sinkron menunggu refresh berhasil). Kondisi dicek ulang di antara batch dan sebelum `pull`, jadi keluar di tengah sinkron menghentikan batch dan tarikan berikutnya.
- Alur satu putaran: `requeueSending` → ulangi { `listPending(batchSize)` → `markSending` → `push` → `markResult` → `pruneAcknowledged` → `notifyDataChanged('outbox')` } sampai antrean kosong → `pull`.
  - Operasi tanpa balasan dianggap gagal: yang dibalas tetap disimpan, sisanya kembali `pending` dengan `lastError`, lalu backoff.
  - `pull` jalan di setiap putaran (juga saat antrean kosong) dan **tidak pernah mendahului push**. Push yang gagal melewatkan `pull`.
  - `conflict` dan `rejected` tidak dibuang dan tidak dikirim ulang; mereka menunggu pengguna (`dismiss`, §4.7).
- **Single-flight:**
  - Dalam satu tab, pemicu selama sinkron berjalan tidak memulai push kedua. Pemicu itu menambah satu putaran (push dan pull) setelah putaran berjalan selesai, agar operasi yang baru diantre ikut terkirim.
  - Lintas tab memakai `navigator.locks` (`batas-harian:sync`, `ifAvailable`). Tab yang tidak mendapat kunci melewatkan gilirannya. Tanpa Web Locks, hanya single-flight per tab; pengiriman ganda lintas tab ditangani server lewat `duplicate`.
- **Backoff:** setiap kegagalan (push atau pull) menjadwalkan retry `min(baseDelayMs · 2^(n−1), maxDelayMs)` (bawaan 1 detik s.d. 5 menit). Hitungan direset hanya bila putaran benar-benar berjalan dan berhasil; kalah kunci lintas tab tidak mereset backoff dan tidak menjadwalkan retry. Retry yang jatuh saat offline atau belum login dilewati; event `online` memicu lagi.

### 4.9 Sinkron transaksi (`src/lib/sync/`, D-17, kontrak §3.3 #21–#22 dan §3.4)

| File                      | Isi                                                                                                                        |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `transactions-api.ts`     | `toSyncOperation`, `pushTransactions` (`POST /sync/transactions`), `fetchTransactionsPage` (`GET`), `SessionChangedError`. |
| `mirror.ts`               | `upsertTransactions(rows)`: upsert ke store `transactions` bila `incoming.version ≥ local.version`, satu transaksi IDB.    |
| `transactions-sync.ts`    | `pullTransactions()` dan `createTransactionSyncRunner()` (menyambung push, pull, `authStore`, `navigator.onLine`).         |
| `status.ts`               | `useSyncStatus()`, `readSyncStatus()`, `markSynced()`, kunci kv `sync.transactions.lastSyncedAt`.                          |
| `use-transaction-sync.ts` | `useTransactionSync()`, dipasang di `AuthenticatedLayout`.                                                                 |

- **Push** (`pushTransactions`):
  - Operasi outbox dipetakan ke `SyncOperation` dengan memilih field kontrak satu per satu. Server memakai `whitelistValidation`, jadi satu field asing membuat seluruh batch ditolak 400 dan antrean macet permanen.
  - Batch bawaan runner 50 operasi (batas server 100), urut `createdAt`. Server memproses berurutan; edit pada id yang sama dalam satu batch (mis. create yang dikirim ulang bersama update-nya) diterapkan sesuai urutan.
  - Hanya balasan untuk `clientId` yang dikirim yang diterima; balasan nyasar dibuang agar tidak mengubah operasi lain. Operasi tanpa balasan (respons parsial) ditangani runner sebagai gagal dan dicoba lagi; server membalasnya `duplicate`.
  - Baris `transaction` dari setiap balasan (`created`, `updated`, `deleted`, `duplicate`, `conflict`, dan tombstone) masuk ke cermin **sebelum** status dikembalikan ke runner. Proses yang mati di antaranya hanya membuat operasi dikirim ulang dan dibalas `duplicate`; baris tidak pernah hilang. Kode `rejected` disimpan sebagai pesan Bahasa Indonesia di `lastError`.
  - `conflict` (server menang, hapus menang): cermin langsung berisi versi server; operasi yang kalah tetap di outbox sampai pengguna menutupnya.
  - Tab yang tertutup di tengah push meninggalkan operasi `sending`; sinkron berikutnya mengembalikannya ke `pending` (`requeueSending`) dan server membalas `duplicate` bila sudah diproses.
- **Pull** (`pullTransactions`):
  - Kursor opak dari kv `sync.transactions.cursor`. Halaman diambil sampai `hasMore: false` (atau halaman kosong, agar tidak berputar). Per halaman: **tulis baris ke cermin dulu, baru simpan kursor**. Gagal di tengah hanya mengulang halaman itu (upsert idempoten), tidak pernah melewatkan baris.
  - `initialPulled` (kv `sync.transactions.initialPulled`) menjadi `true` setelah tarikan pertama selesai; layar yang butuh data lengkap di perangkat baru menunggunya.
  - `cursorInvalid` (400): kursor dan `initialPulled` dibuang, tarikan diulang dari awal satu kali. Gagal lagi → backoff.
  - Aturan upsert `incoming.version ≥ local.version` berlaku untuk push dan pull, sehingga balasan lama yang tiba belakangan tidak menimpa versi lebih baru.
- **Sesi dan token (D-18):**
  - Runner hanya jalan saat `authStore.status === 'authenticated'`. Token yang sudah kedaluwarsa (mis. aplikasi terbuka semalaman) ditangani interceptor `api`: 401 → refresh satu kali → request diulang. Mengulang `POST` aman karena idempotensi `clientId`. Refresh ditolak → store dikosongkan, runner berhenti, operasi tetap di outbox.
  - Penanda sesi (id pengguna) dicatat sebelum request. Bila saat balasan tiba sesi sudah berakhir atau berganti pengguna (`SessionChangedError`), balasan dibuang dan tidak ditulis ke IndexedDB yang sudah dikosongkan atau milik pengguna lain.
- **`useTransactionSync()`** (di `AuthenticatedLayout`, bersama `useSessionRecovery`): membuat runner, `start()`, memicu `run()` setiap `authStore.status` berubah menjadi `authenticated` (login, atau pulih dari buka offline karena `online` datang sebelum refresh selesai), dan mendaftarkan `setSyncTrigger` untuk repositori lokal (§4.10). Saat dilepas: `stop()` dan `setSyncTrigger(null)`.
- **Penanda:**
  - `useSyncStatus()` → `{ pending, needsAttention, lastSyncedAt }`. `pending` = `countPending()`, `needsAttention` = jumlah `conflict`/`rejected`. Dibaca ulang setiap `notifyDataChanged` untuk `outbox`/`kv` (tab ini dan tab lain). `lastSyncedAt` ditulis di kv setelah push dan pull berhasil. Pembacaan yang gagal mempertahankan nilai terakhir.
  - `SyncIndicator` (`src/components/sync/`, `role="status"`) tampil di `AppShell` di bawah `OfflineBanner`: "3 belum tersinkron", atau "Perlu tindakan" (nada `warn`) bila ada konflik/ditolak. Kosong bila semuanya tersinkron.
  - `SyncStateBadge` (`state: 'synced' | 'pending' | 'conflict' | 'rejected'`) untuk baris riwayat: "Belum tersinkron", "Bentrok", "Ditolak"; `synced` tidak menampilkan apa pun.
- Pull berjalan pada pemicu yang sama dengan push (buka aplikasi, `online`, tab terlihat, tulis lokal, login). Belum ada polling berkala.

### 4.10 Repositori transaksi lokal (`src/lib/transactions/`)

| File              | Isi                                                                                                                                                                                                                                                        |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `repository.ts`   | Tulis: `recordTransaction(draft, now?)` → `id`, `editTransaction(id, edit)`, `deleteTransaction(id)`, `discardOperation(clientId)`.                                                                                                                        |
| `view.ts`         | Baca: `listTransactionsView(filter?)`, `getTransactionRow(id)`, `overlayRow` (murni). Tipe `TransactionRow`, `SyncState`, `TransactionFilter`.                                                                                                             |
| `selectors.ts`    | Murni: `accountBalances(accounts, view)` → `Map<accountId, saldo>`, `flexibleSpending(view, categories, {periodStart, today})` → `{spentBeforeToday, spentToday}`, predikat `countsAsFlexibleSpend(row, flexibleIds)` + `flexibleCategoryIds(categories)`. |
| `queries.ts`      | `useTransactionsView(filter?)` (TanStack Query, `networkMode: 'always'`, dibaca ulang saat `transactions`/`outbox` berubah).                                                                                                                               |
| `sync-trigger.ts` | `setSyncTrigger(fn \| null)`, `requestSync()`. Didaftarkan `useTransactionSync()` (§4.9); repositori tidak mengimpor `lib/sync`.                                                                                                                           |
| `time.ts`         | `toOffsetIso(date, offsetMinutes?)` → ISO 8601 ber-offset zona perangkat.                                                                                                                                                                                  |

**Model baca: cermin + overlay.** Penyimpanan lokal = cermin server (store `transactions`, termasuk tombstone) + operasi outbox. `TransactionRow = TransactionDto + { syncState, onServer, operation }`:

- `pending`: ada operasi `pending`/`sending`. Data = cermin ditimpa data operasi (berurutan, terakhir menang). `version` tetap versi server; create lokal `version: 0`, `onServer: false`.
- `conflict` / `rejected`: tidak ada operasi terbuka tetapi ada catatan di outbox. Data = cermin (server menang). Perubahan lokal yang kalah ada di `operation.data`, pesan di `operation.lastError`. `rejected` pada create yang tak pernah sampai ke server menampilkan data lokal (`onServer: false`).
- Operasi `delete` terbuka menyembunyikan baris. Tombstone hanya tampil bila ada catatan `conflict`/`rejected` (edit kalah dari hapus).
- Operasi terbuka pada baris yang sudah tombstone diabaikan (server akan membalas `conflict`).
- Outbox dibaca lebih dulu daripada cermin: pull menulis cermin sebelum operasi di-ack, jadi tidak ada baris yang hilang di antara dua pembacaan.

**Penggabungan outbox (kontrak §3.4):**

| Aksi  | Keadaan                   | Hasil                                                                                  |
| ----- | ------------------------- | -------------------------------------------------------------------------------------- |
| Catat | —                         | create `baseVersion: null`, `occurredAt` = jam perangkat ber-offset                    |
| Ubah  | create/update `pending`   | `data` diganti (`replacePendingData`)                                                  |
| Ubah  | operasi `sending`         | update baru, `baseVersion` = 1 (create) atau `base + 1`                                |
| Ubah  | tanpa operasi             | update `baseVersion = cermin.version` (tanpa cermin = buat ulang yang ditolak, `null`) |
| Hapus | create `pending`          | operasi dibuang, tidak pernah terkirim                                                 |
| Hapus | update `pending`          | update dibuang, diganti delete                                                         |
| Hapus | `sending` / tanpa operasi | delete baru                                                                            |

**`source` tidak bisa diubah (kontrak sprint3 §4).** `TransactionEdit` tidak membawa `source`; `editTransaction` selalu mengirim `source` baris yang diubah (cermin, atau data lokal untuk create yang belum sampai ke server), sehingga update baris `recurring` dan `adjustment` tidak ditolak `sourceImmutable` walau form catat membentuk `source: 'manual'`. Buat baru dari UI hanya `manual` (form catat, transfer) atau `adjustment` (koreksi saldo); `recurring` hanya dibuat worker BE (`sourceNotAllowed` bila klien mencobanya) dan masuk lewat pull biasa.

Mengubah atau menghapus baris menutup catatan `conflict`/`rejected` miliknya (pengguna sudah menindaklanjuti). `editTransaction` melempar untuk id tak dikenal/sudah dihapus; `deleteTransaction` idempoten. Setiap tulis: `notifyDataChanged('outbox')` lalu `requestSync()`.

**Saldo dan U lokal.** Baris dihitung bila `deletedAt === null` dan (`onServer` atau `syncState === 'pending'`), sehingga `rejected` yang tak pernah sampai ke server tidak ikut (server pun tidak menghitungnya). U = pengeluaran kategori fleksibel bersumber `manual` atau `recurring` (BR-2); `adjustment` tidak dihitung. `kind` kategori yang berlaku sekarang dipakai untuk seluruh periode (A-17). Tabel kasus `test/lib/transactions/selectors.test.ts` sama dengan e2e BE-4/BE-6.

Aturan "baris yang dihitung sebagai belanja fleksibel" hanya ada di `countsAsFlexibleSpend` (tanpa syarat tanggal; pemanggil memotong periode). Pemakainya: `flexibleSpending` (U Beranda/Anggaran) dan `envelopeUsage` (terpakai amplop, §5.1). Jangan menyalin kondisinya di tempat lain. Tes paritas di `test/lib/budgets/envelope.test.ts`: untuk baris campuran yang sama dan semua kategori fleksibel ber-jatah, Σ `used` amplop = `spentBeforeToday + spentToday`.

### 4.11 Catatan tes IndexedDB dan sinkron

- `fake-indexeddb` butuh `structuredClone`, yang tidak tersedia di jsdom. Tes IndexedDB mengimpor `test/lib/db/structured-clone.ts` (shim `node:v8`) sebelum `import 'fake-indexeddb/auto'` per file. Environment `node` tidak dipakai karena `test/setup.ts` mengakses `window`.
- Tes sinkron (`test/lib/sync/transactions-sync.test.ts`) memakai `FakeSyncServer` (`test/lib/sync/fake-server.ts`), implementasi kontrak §3.3 #21–#22 dan §3.4 (pemrosesan berurutan, `sync_receipts`, hapus menang, server menang, kursor `syncSeq`) yang dipasang sebagai adapter axios pada `api`, sehingga interceptor dan refresh token asli ikut berjalan. Ia punya sakelar kegagalan: respons hilang setelah diproses, respons parsial, 5xx, kursor rusak. **Perbarui bersamanya bila §3.4 berubah.** Uji terhadap BE sungguhan dilakukan di S2-FE-13 setelah `SyncModule` BE terdaftar.

### 4.12 Web Push di perangkat (`src/lib/pwa/push.ts`, F10-2, F10-4)

- **Keadaan** `PushDeviceState`: `checking`, `unknown` (kv gagal dibaca), `ios-install`, `unsupported`, `no-service-worker`, `denied`, `inactive`, `active`. Disimpan di modul (store eksternal), dibaca lewat `usePushDeviceState()` / `usePushActive()` (`push-status.ts`; `usePushActive()` = `true`/`false`, `undefined` selama `checking`/`unknown`). Pelanggan pertama dan tab yang kembali terlihat memicu pemeriksaan ulang.
- **`active`** hanya bila izin `granted`, langganan peramban ada, endpoint-nya sama dengan kv `push.endpoint`, dan kunci langganan sama dengan kunci VAPID server terakhir yang diketahui.
- **Urutan pemeriksaan:** iOS/iPadOS belum dipasang (`platform.ts`; iPadOS dikenali dari "Macintosh" + layar sentuh) → Push API tidak ada → izin `denied` → service worker → langganan + kv. Semua operasi langganan (periksa, aktifkan, matikan, penjaga akun) berjalan bergiliran di satu antrean.
- **Service worker:** `navigator.serviceWorker.ready` tidak pernah selesai tanpa SW (mis. `pnpm dev`), jadi dibatasi `SERVICE_WORKER_TIMEOUT_MS` (5 detik) lalu `no-service-worker`; bila SW siap belakangan, keadaan diperiksa ulang.
- **Aktifkan** (`enablePush(vapidPublicKey)`): izin diminta sebelum `await` apa pun, langsung dari klik (Safari menolak izin yang kehilangan gestur), karena itu tombol baru aktif setelah `GET /push/config` dimuat. Lalu `subscribe({ userVisibleOnly: true, applicationServerKey })`; langganan lama dengan kunci server berbeda dicabut dulu. Endpoint ditulis ke kv sebelum `POST /me/push-subscriptions` (`userAgent` di-trim, maks 255). Pendaftaran gagal → langganan peramban dicabut dan kv dihapus.
- **Matikan** (`disablePush`): `DELETE` di server (boleh gagal), lalu cabut di peramban dan hapus kv; yang pasti menghentikan notifikasi adalah pencabutan di peramban. Uji yang dibalas 409 `noPushSubscription` melepas langganan peramban (`forgetPushSubscription`) agar bisa diaktifkan ulang.
- **Penjaga akun** (`usePushOwnerGuard`, dipasang di `AppShell`): setiap sesi menjadi `authenticated`, langganan peramban yang bukan milik akun itu (kv kosong/berbeda; kv ikut terhapus saat pemilik berganti) dicabut. Tidak berjalan saat sesi `unknown`/`offline` dan tidak mencabut bila kv gagal dibaca.
- **Akhir sesi:** sebelum `signOutAction`, `releasePushOnSignOut()` menghapus endpoint (langganan peramban dan kv) di server dengan batas `SESSION_END_SERVER_TIMEOUT_MS` (2,5 detik), lalu mencabut di peramban (`SESSION_END_BROWSER_TIMEOUT_MS`, 1 detik), tanpa antrean dan tanpa pernah gagal. Setelah hapus akun berhasil, `releasePushOnAccountDeleted()` hanya mencabut di peramban (baris server terhapus cascade). `src/lib/auth/**` tidak berubah.
- **Tes:** `test/lib/pwa/push.test.ts`, `push-status.test.tsx` (peramban palsu `test/lib/pwa/fake-push.ts`), `test/components/layout/app-shell-push.test.tsx`, `test/routes/profile/session-push.test.tsx`.

### 4.13 Anjuran pasang (`src/lib/pwa/install-prompt.ts`, `src/components/pwa/install-banner.tsx`)

- `beforeinstallprompt` ditangkap sejak modul dimuat (impor efek samping di `main.tsx`) dan `preventDefault` menahan tawaran bawaan; `appinstalled` menyembunyikan spanduk.
- Spanduk tampil bila: hari lokal perangkat setelah `pwa.firstVisitOn` (dicatat saat kunjungan pertama ke area terautentikasi), `pwa.installDismissed` belum `true`, belum terpasang (`display-mode: standalone` / `navigator.standalone`), dan peramban bisa memasang (ada `beforeinstallprompt`, atau iPhone/iPad dengan panduan Bagikan → Tambah ke Layar Utama). Disembunyikan di onboarding.
- Spanduk ada di alur halaman `AppShell` (antara penanda sinkron dan konten), bukan melayang: tidak menutupi navigasi bawah, tombol Catat, atau prompt pembaruan. "Nanti saja"/"Mengerti" dan jawaban dialog pasang menulis `pwa.installDismissed`.
- **Tes:** `test/lib/pwa/install-prompt.test.ts`, `test/components/pwa/install-banner.test.tsx`.

## 5. Engine batas harian

- Sumber kanonik: `be-keuangan/src/shared/budget-engine/` (D-07). Salinan FE di `src/shared/budget-engine/` diisi hanya lewat `scripts/sync-engine.sh <fe-keuangan>`. Jangan diedit manual.
- Berkas: `budget-engine.ts`, `fixtures.json`, `ENGINE_SHA256`.
- Tes paritas `test/shared/budget-engine/parity.test.ts` menjalankan seluruh kasus fixtures (90 kasus) dan mencocokkan sha256 kedua berkas dengan `ENGINE_SHA256`. Fungsi publik engine wajib terdaftar di `ENGINE_FUNCTIONS` pada tes itu (termasuk `periodAfter` dan `periodProgress`) dan punya kasus di fixtures.
- ESLint mengabaikan `src/shared/budget-engine/**`. `.gitattributes` memberi `-text` pada direktori ini agar byte tidak diubah.

### 5.1 Data anggaran dan target (`src/lib/budgets`, `src/lib/goals`)

- **Anggaran** (`src/lib/budgets`)
  - `loadBudget()` → `GET /budgets/current`, hasil `{ budget: BudgetDto | null, source }`. Server membuat periode berjalan secara lazy (menyalin periode terakhir, F02-5); `null` = pengguna belum pernah punya anggaran dan tidak membuat baris.
  - Cache: kv `budget.current` (nilai `null` juga disimpan). Gagal jaringan → isi kv dengan `source: 'cache'`; kunci belum pernah ditulis → error diteruskan.
  - `useBudget()` (kunci query `['budgets','current']`) baca-saja saat offline/cache (`readOnly`), refetch saat koneksi kembali. `useSaveBudget`, `useSetAllocation({categoryId, amount|null})`, `useMoveAllocation`: respons `BudgetDto` penuh menggantikan cache kv dan cache query tanpa GET ulang.
  - `mapBudgetError(error)`: `fixedItems[i].field` → `fixedItems[i][field]`, `fixedItems` (total di atas safe integer) → `fixedItemsTotal`, `income`, sisanya `form`. Respons server mengurutkan `fixedItems` (dueDay naik, null terakhir, lalu name, id), jadi indeks error mengacu ke urutan **kiriman**, bukan urutan respons.
- **Target** (`src/lib/goals`)
  - `loadGoals()` mengambil semua status sekali (`status=all&isPaginate=false`), mengganti store `goals`; penyaringan arsip di klien (`filterGoals`, `findPrimaryGoal`, `upsertGoal` di `select.ts`). Offline → store `goals`.
  - `useGoals`, `useSaveGoal` (buat/ubah), `useArchiveGoal`, `useDeleteGoal`. Setelah mutasi, baris ditulis ke IndexedDB dan cache query, lalu daftar target dan anggaran di-invalidate: yang utama berpindah dan S/F anggaran bisa berubah (K-6).
  - Status tampilan (`status.ts`), satu sumber untuk layar Target dan Beranda: `goalProgressTone(goal)` (kelas bilah; tabungan `bg-brand`, batas belanja D-02: ≥ 80% `bg-warn`, > 100% `bg-danger`) dan `goalSpendingBadge(goal)` (`StatusBadge` "Waspada" / "Melewati batas", `null` untuk tabungan atau di bawah 80%). `progressPercent` dari server, tidak dihitung ulang.
  - `mapGoalError`: `goalUnrealistic` ke `targetAmount` (dengan "Maksimal Rp … per bulan." dari `meta.maxRealistic` bila dikirim), `deadlineInPast` ke `deadline`, `goalLimitReached` ke `form`. Kode BE-8 tanpa pesan lokal tampil dengan `detail` dari server (`getMessageByCode` jatuh ke `detail` untuk kode tak dikenal), dipetakan ke field lewat `attr`: `deadlineNotAllowed` (400, `deadline`: batas belanja tidak boleh bertenggat), `goalArchived` (400, `isPrimary`: target diarsipkan tidak bisa jadi utama), dan `goalPrimaryConflict` (409, `isPrimary`: jaring pengaman indeks unik target utama; tidak diharapkan muncul karena server menulis serial per pengguna, klien cukup memuat ulang daftar). Field `isPrimary` belum punya isian form, jadi pesannya masuk ke pesan form.
- **Fungsi murni** (`src/lib/budgets/daily-limit.ts`)
  - `computeDailyLimitView({ budget, primaryGoal, today, periodStartDay, spending })` → `{ limit, remainingToday, remainingPeriod, status, initialPlan, daysLeft, projected } | null` (`null` bila `budget` atau `income` null).
    - `today` dalam periode `budget`: F = `budget.flexibleFund` dari server (S terkunci, K-6).
    - `today` setelah `periodEnd` (proyeksi offline, F02-5): `periodAfter`, atau `periodFor` bila hari ini sudah melewatinya juga; `income`/`fixedTotal` disalin; S = `savingsNeed(primaryGoal)` hari ini; F = `flexibleFund`. `projected: true`.
    - `spending = { spentBeforeToday, spentToday }` harus dihitung untuk periode dari `resolveBudgetPeriod` (diekspor untuk itu).
  - `previewOnboarding({ income, fixedTotal, goal, today, periodStartDay })` → `{ F, S, limit, rejected, maxRealistic }` (B_h tanpa pengeluaran di periode yang memuat `today`; BR-5).
- **Pemakaian amplop** (`src/lib/budgets/envelope.ts`, F06-4, A-S3-7)
  - `envelopeUsage({ allocations, categories, rows, period: { start, today } })` (murni) → per kategori fleksibel yang punya jatah, urut `allocations`: `{ categoryId, allocated, used, remaining, percent, exhausted }`.
    - `used` = Σ baris `countsAsFlexibleSpend` (§4.10) kategori itu dengan `occurredOn ∈ [start, today]`, termasuk antrean.
    - `remaining = allocated − used` (negatif = lebihnya); `percent = floor(used·100/allocated)`, boleh > 100, 0 bila jatah 0; `exhausted = allocated > 0 && used ≥ allocated` (tepat 100% sudah habis, tanpa ambang 80%).
    - Tidak masuk: jatah `null`, kategori tanpa jatah, kategori `fixed` (termasuk yang berganti jadi tetap, A-17). Kategori fleksibel yang diarsipkan tetap dihitung bila masih memegang jatah.
  - `defaultAllocations(categories)`: jatah default kategori fleksibel aktif (`monthlyLimit`, D-11), untuk periode proyeksi.
  - `useEnvelopeUsage()` → `{ usage, exhaustedCategoryIds, isPending }`. Periode dan tanggal sama dengan `useDailyLimit`; semua dari data perangkat (`useBudget`, `useCategories`, `useTransactionsView`), jadi jalan offline dan berubah seketika setelah mencatat. Periode proyeksi memakai `defaultAllocations`. Tidak me-refetch anggaran (tugas `useDailyLimit`).

### 5.2 Transaksi berulang (`src/lib/recurring/`, F08, A-S3-4)

| File         | Isi                                                                                                                                                                                                                                                                                 |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `api.ts`     | `loadRecurringRules(params)` (`GET /recurring`), `createRecurringRule`, `updateRecurringRule(id, input)` (termasuk `paused`), `deleteRecurringRule` (204), `fetchUpcomingRecurring({ days })` (`GET /recurring/upcoming`), `cacheRecurringRule`/`uncacheRecurringRule` (kv).        |
| `queries.ts` | `useRecurringRules(params)` (`{ ...query, readOnly }`), `useUpcomingRecurring({ days })`, `useSaveRecurring`, `usePauseRecurring`, `useDeleteRecurring`. Kunci `['recurring']` (induk semua kueri berulang), `recurringRulesQueryKey(params)`, `upcomingRecurringQueryKey(params)`. |
| `errors.ts`  | `mapRecurringError(error)` → `{ <field>?, form? }`: `attr` yang merupakan field `RecurringRuleInput` jadi pesan field; sisanya (`recurringLimitReached`, 404, `paused`) jadi `form`. Jaringan → `NETWORK_ERROR_MESSAGE`.                                                            |

- **Daftar:** parameter bawaan `status=all&isPaginate=false&orderBy=createdAt:DESC` selalu dikirim (sama dengan bawaan `BaseService` BE, agar urutan offline = urutan server); parameter pemanggil menimpa. Maksimal 50 aturan (A-S3-5), jadi layar memakai daftar lengkap dan menyaring di klien.
- **Cache offline baca-saja** (kv `recurring.list`, pola `useBudget`): hanya respons daftar lengkap yang menimpa kv (satu kunci, tanpa cache parsial). `navigator.onLine === false` atau galat jaringan → kv bila pernah ditulis, selain itu error jaringan diteruskan; error server tidak ditutupi cache. Hasil dari kv diturunkan meniru server: saring `status` (`paused` = `pausedAt ≠ null`), urut `orderBy` (`null` terakhir untuk ASC, pertama untuk DESC, seperti PostgreSQL), paginasi dengan `meta`. `readOnly = !online || source === 'cache'`; koneksi kembali saat menampilkan cache → ambil ulang.
- **Mutasi hanya online:** dibungkus `onlineOnly` (§5.4), jadi offline ditolak di klien sebagai `ApiError` `network_error` tanpa request (selain UI menonaktifkan lewat `readOnly`). Sukses → aturan di-upsert/dihapus di kv lalu `invalidateQueries(['recurring'])` (daftar + upcoming). Anggaran/batas harian tidak di-invalidate: aturan tidak membuat transaksi seketika; transaksi hasil worker masuk lewat pull sinkron biasa (§4.9).
- **Upcoming** tidak di-cache; `networkMode` bawaan sehingga kueri ditahan selama offline.

### 5.3 Batas harian dari server (`src/lib/daily-limit/server.ts`, F07, T7)

- `fetchServerDailyLimit(date?)` → `GET /daily-limit` (`?date=` hanya bila diisi). `useServerDailyLimit({ enabled, date? })` → `{ dailyLimit: DailyLimitDto, source: 'server' | 'cache' }`; kunci `['dailyLimit', 'server', date ?? today]` dengan `today` dari `useToday(user.timezone)`, jadi berganti pada tengah malam lokal.
- Cache kv `dailyLimit.server`: ditulis hanya dari hasil `source: 'live'`; dibaca (offline tanpa request, atau setelah galat jaringan) hanya bila yang diminta hari ini **dan** `cached.date === today` sesi. Snapshot tanggal lampau tidak di-cache. Error server (`budgetNotFound`, `incomeRequired`) tidak ditutupi cache.
- Dipakai Beranda sebagai pengganti sementara selama riwayat lokal belum lengkap (§7.5) dan untuk ringkasan kemarin (`date` = kemarin, §7.5). Angka server hanya menghitung transaksi yang sudah tersinkron (A-S3-3).

### 5.4 Data Sprint 4: saran, notifikasi, laporan (A-S4-4)

- **Hanya online.** Saran (`src/lib/advice`), pengaturan/langganan notifikasi (`src/lib/notifications`), laporan, dan ekspor CSV (`src/lib/reports`) tidak di-cache ke IndexedDB; semua kueri `retry: false`. Mutasi dan unduhan dibungkus `onlineOnly` (`src/lib/query/online-only.ts`, juga dipakai mutasi berulang §5.2) dengan `networkMode: 'always'`: saat `navigator.onLine` false ditolak sebagai `ApiError` jaringan tanpa request, sehingga pemetaan error memberi pesan koneksi yang sama dengan kegagalan jaringan sungguhan.
- **Saran** (`useAdvice({ today, enabled })`): kunci `['advice', today]`, `select` = `selectTodayAdvice` (`select.ts`: hanya `shownOn === today` menurut zona sesi, maks 2, urutan server), jadi saran kemarin yang masih di cache tidak tampil dan pergantian `today` membuat kueri baru. `staleTime: 0`, `refetchOnMount`, `refetchOnWindowFocus` (worker menulis saran tiap 5 menit, bawaan global 5 menit terlalu lama). `enabled` dipegang pemanggil (online). `useAdviceFeedback`: sukses → butir di semua kunci `['advice', *]` diganti hasil server (`setQueriesData`), tanpa ambil ulang dan tanpa pembaruan optimis.
- **Notifikasi** (`api.ts`, `queries.ts`): `usePushConfig`, `useNotificationSettings`, `useUpdateNotificationSettings` (hasil server ditulis ke `['notification-settings']`, tanpa ambil ulang), `useSendTestNotification`. `PUT /me/notification-settings` selalu mengirim tepat lima field; `POST /me/push-subscriptions` hanya `endpoint`, `keys.p256dh`, `keys.auth`, `userAgent` (aman diberi `PushSubscription.toJSON()`, yang juga memuat `expirationTime` dan akan ditolak `whitelistValidation`). `registerPushSubscription(input)` / `unregisterPushSubscription(endpoint)` adalah fungsi polos untuk dipakai di luar komponen (§4.12); `DELETE` membawa body `{ endpoint }` lewat `config.data` axios.
- **Laporan:** `useReportPeriods` / `useMonthlyReport({ periodStart }, { enabled })` memakai `staleTime: 0`, `refetchOnMount: true` (menimpa bawaan global), jadi diambil ulang setiap layar dibuka, periode berganti, dan koneksi kembali. `useRefetchReportsAfterSync` (`sync.ts`) mendengarkan `subscribeDataChanged('kv')` dan membandingkan `SYNC_LAST_SYNCED_KEY`; setiap nilainya berubah (putaran sinkron selesai, tab ini atau tab lain) semua kueri `['reports', …]` di-invalidate.
- **Unduh CSV:** `fetchTransactionsCsv({ from, to })` meminta `responseType: 'arraybuffer'` dan membungkus byte server ke `Blob` `text/csv;charset=utf-8` apa adanya (BOM UTF-8 ikut). Body error biner diurai `transformResponse` sinkron per permintaan (status non-2xx: `TextDecoder` + `JSON.parse`), sehingga interceptor tetap membentuk `ApiError` ber-`code` dan 401 tetap melewati refresh lalu mengulang permintaan; karena harus sinkron, dipakai `arraybuffer`, bukan `blob`. Nama berkas `transaksi-<from>-<to>.csv` dibentuk di klien (`Content-Disposition` tidak terekspos lewat CORS), jadi `from` dan `to` wajib. `triggerDownload(blob, filename)` (`download.ts`): object URL, `<a download>` sementara, klik, lepas; URL dicabut setelah `REVOKE_DELAY_MS` (40 detik, Safari/Firefox membaca blob URL secara asinkron).
- **Tes:** `test/lib/advice`, `test/lib/notifications`, `test/lib/reports` (`queries`, `sync`, `api`, `download`).

## 6. Kontrak API dan error

- **Tipe kontrak** ada di `src/types/api/{auth,user,account,category,transaction,budget,goal,sync,daily-limit,recurring,advice,notifications,report}.ts` dan wajib sama persis dengan kontrak BE (sprint1-breakdown §2.2, sprint2-breakdown §3.2, `docs/contracts/sprint3.md`, `docs/contracts/sprint4.md`). `UserDto` membawa `username` (D-25). Envelope sukses `Response<T>` / `ListResponse<T>` dan `ErrorResponse` ada di `src/types/response.ts`. `ErrorResponse.path` opsional karena cabang 400 LazyNest tidak mengirimnya.
- **Tipe Sprint 3:**
  - `daily-limit.ts`: `DailyLimitDto` (`GET /daily-limit?date=`, `source: 'live' | 'snapshot'`), `DailyLimitParams`.
  - `recurring.ts`: `RecurringFrequency`, `RecurringType` (`expense | income`), `RecurringRuleInput`, `RecurringRuleDto`, `RecurringRuleUpdateInput` (tanpa `type`, plus `paused`), `RecurringStatus`, `RecurringListParams`, `RecurringUpcomingDto`, `RecurringUpcomingParams`. FE tidak menghitung jadwal.
  - `TransactionSource` = `'manual' | 'adjustment' | 'recurring'` (aturan kirim di §4.10). Di Riwayat, baris `recurring` diubah lewat form catat seperti manual, ditandai "Berulang" di subjudul, dan ikut total keluar harian; "terakhir dipakai" di Beranda tetap hanya dari baris `manual`.
  - `UserDto.pendingTimezone?: PendingTimezone | null` (`{ timezone, effectiveOn }`, D-06). Opsional karena sesi/cache offline lama tidak membawanya; zona yang dipakai tetap `user.timezone`.
- **Tipe Sprint 4** (`docs/contracts/sprint4.md`):
  - `advice.ts` (§4): `AdviceRuleCode` (`R01`–`R05`), `AdviceFeedback`, `AdviceDto`, `AdviceFeedbackInput` (`POST /advice/:id/feedback`). FE tidak menghitung saran.
  - `notifications.ts` (§2): `NotificationSettings` (PUT wajib lengkap), `PushConfigDto` (`vapidPublicKey: null` = push mati di server), `PushSubscriptionInput`, `PushSubscriptionDto`, `PushUnsubscribeInput` (`DELETE /me/push-subscriptions`, 204), `TestNotificationDto`, `PushPayloadKind`, `PushPayload` (muatan yang dibaca `public/push-handler.js`, §4.1).
  - `report.ts` (§5–§6): `ReportPeriodDto`, `MonthlyReportDto` (dengan `ReportCategoryExpense`, `ReportDayCounts`, `ReportSavings`), `MonthlyReportParams` (`periodStart?`), `TransactionsCsvParams` (`from?`, `to?`, CSV `GET /exports/transactions.csv`).
- **Item error** (`ErrorItem`, `src/types/response.ts`; juga `SyncError` di `SyncResultDto.errors`): `{ code, detail, attr, meta? }` (kontrak `docs/contracts/sprint2-selisih-kontrak.md` §1). `meta: Record<string, number | string>` hanya ada bila error membawanya dan diteruskan apa adanya oleh `ApiError` (interceptor tidak membangun ulang item). Angka untuk UI diambil dari `meta`; teks `detail` **tidak boleh di-parse**. Pemakai saat ini: `goalUnrealistic` (400, `attr: targetAmount`) dengan `meta.maxRealistic` = `max(0, P − T)` dari engine server.
- **`occurredAt` dari server** (`TransactionDto`, push dan pull sinkron) dikirim ber-offset zona profil pengguna (mis. `+07:00`), bukan `Z`; instannya sama dengan yang dikirim klien, offset perangkat asli tidak disimpan. Klien hanya membandingkan lewat `Date.parse`, jadi offset apa pun aman.
- **`ApiError`** (`src/lib/errors/api-error.ts`) membungkus error axios:
  - `isValidationError()` → `type === 'validationError'` (400).
  - `isAuthenticationError()` → status 401.
  - `isConflict()` → status 409 (mis. `emailTaken`, `usernameTaken`, `accountNameTaken`).
  - `isServerError()` → status ≥ 500. `isNetworkError()` → tidak ada respons terstruktur (`type: 'network_error'` buatan FE).
  - `hasErrorCode(code)` hanya menerima `ErrorCode` dari katalog.
  - `getLocalizedMessages()` memakai `getErrorItemMessage` (lihat di bawah), jadi angka dari `meta` ikut tampil.
- **Peta pesan** (`src/lib/errors/map.ts`): `errorMessages` memetakan katalog kode BE (§2.5) dan kode constraint class-validator (`isEmail`, `minLength`, `matches`, `isTimeZone`, dst.) ke pesan Bahasa Indonesia. Kode tak dikenal jatuh ke `detail` dari BE, lalu ke fallback. Kode baru di BE wajib ditambahkan di sini. Kode Sprint 2 (sprint2-breakdown §3.7: anggaran, target, amplop, dan per operasi sinkron) serta constraint `isDateString`, `isISO8601`, `isUUID`, `isArray`, `arrayMinSize`, `arrayMaxSize` sudah terdaftar. Kode Sprint 3 (kontrak sprint3 §8): `dateInFuture`, `snapshotNotFound`, `startOnInPast`, `scheduleFieldInvalid`, `recurringLimitReached`, `recurringTypeImmutable`, `accountHasRecurringRules`, serta per operasi sinkron `sourceNotAllowed` dan `sourceImmutable`. Kode Sprint 4 (kontrak sprint4 §11): `pushEndpointNotAllowed`, `pushNotConfigured`, `noPushSubscription`, `dateRangeInvalid`, `exportTooLarge` (`budgetNotFound`, `incomeRequired` dipakai ulang).
  - Sprint 4 juga menambah `isPushKeys` (validasi `keys` langganan push, BE-2). Pemeta per fitur: `getAdviceErrorMessage` (`lib/advice/errors.ts`, satu pesan untuk umpan balik saran), `mapNotificationError` (`lib/notifications/errors.ts`, `attr` = field `NotificationSettings`, sisanya `form`), `mapExportError` (`lib/reports/errors.ts`, `attr` `from`/`to`, sisanya `form`). Ketiganya memberi `NETWORK_ERROR_MESSAGE` untuk error jaringan. Hasil `POST /me/notifications/test` (`{ sent, removed, failed }`) dijelaskan dalam kalimat oleh `describeTestResult` (`lib/notifications/test-result.ts`).
  - `getErrorItemMessage(item, fallback?)` = pesan kode seperti `getMessageByCode`, ditambah angka dari `meta` bila ada: `goalUnrealistic` dengan `meta.maxRealistic` (number) → pesan katalog + "Maksimal Rp … per bulan." (nilai server jadi sumber utama). Tanpa `meta` jatuh ke pesan katalog saja; pratinjau engine di form target tetap menampilkan maksimum hitungan klien bila klien sendiri menolak. Dipakai `ApiError.getLocalizedMessages`, `mapGoalError`, dan pesan `rejected` sinkron (`pushTransactions`).

## 7. Kerangka layar

- Rute grup `(authenticated)` dirender di dalam `AppShell` (`src/components/layout/app-shell.tsx`): satu kolom `max-w-md` di tengah, mobile-first, dengan padding `env(safe-area-inset-*)` untuk poni dan home indicator. Efektif penuh di perangkat setelah `index.html` memakai `viewport-fit=cover`.
- `AuthenticatedLayout` (`src/routes/(authenticated)/route.tsx`) memasang `useSessionRecovery()` (§3.9) dan `useTransactionSync()` (§4.9), lalu merender `AppShell`. Di atas konten, `AppShell` menampilkan `OfflineBanner`, `SyncIndicator` (penanda belum tersinkron / perlu tindakan, §4.9), lalu `InstallBanner` (§4.13, tidak di onboarding). `AppShell` juga memasang `usePushOwnerGuard()` (§4.12).
- Navigasi bawah (`BottomNav`) dibentuk dari `NAV_ITEMS` (`src/components/layout/nav-items.ts`): Beranda, Riwayat, Anggaran, Target, Profil (5 slot penuh, K-12/D-37). Komponen **disembunyikan bila item < 2**. Item fitur ditambahkan di `NAV_ITEMS`, bukan di komponen. Item `/` aktif hanya pada path persis. Layar tanpa slot (Akun, Kategori, Transaksi berulang, Laporan, Notifikasi) dibuka dari Profil (`ManageLinks`, §7.8); Laporan juga dari Beranda.
- Daftar rute: `(auth)` = `/sign-in`, `/sign-up` (publik); `(authenticated)` = `/`, `/accounts`, `/categories`, `/profile`, rute Sprint 2 `/transactions` (§7.11), `/onboarding` (§7.12), `/goals` (§7.13), `/budget` (§7.14), rute Sprint 3 `/recurring` (§7.15), dan rute Sprint 4 `/reports` (§7.16), `/profile/notifications` (§7.17). Rute baru masuk `routeTree.gen.ts` (dan tautan masuknya) di subtask integrasi sprint. `test/routes/routes.test.tsx` memeriksa semua rute terdaftar dan dirender di dalam `AppShell`. Guard: §3.6; buka offline: §3.9.
- **`src/routeTree.gen.ts` di-commit.** Dev server dan `pnpm generate-routes` (`tsr generate`) menulisnya; setiap menambah, memindah, atau menamai ulang rute, jalankan perintah itu dan commit hasilnya, kalau tidak tipe `<Link to>` tidak mengenal rute baru. Komponen lokal rute berada di `-components/` (diabaikan generator).

### 7.1 Komponen UI dasar (`src/components/ui`)

- Boilerplate tidak punya primitif form/dialog (hanya `components/core/data-table` untuk tabel admin), jadi semua komponen dibuat baru. Impor dari barrel: `import { Button, RupiahInput } from '#/components/ui'`. **Fitur wajib memakai komponen ini**, bukan `<input>`/`<button>` mentah dengan kelas Tailwind sendiri.
- Tanpa dependensi baru: Tailwind 4, React 19 (`ref` sebagai prop), `createPortal`. Warna dan bentuk memakai token tema (§7.3), bukan warna mentah Tailwind. Cincin fokus keyboard seragam (`focusRing` di `cx.ts`); target sentuh minimal 44 px (tombol dan input `min-h-12`).
- **Kontrol isian berlabel** (`TextField`, `Select`, `RupiahInput`) memakai `FieldShell` (`field.tsx`):
  - `label` wajib, dirender sebagai `<label htmlFor>`. `id` otomatis dari `useId()` bila tidak diberikan.
  - `hint` dan `error` ditautkan lewat `aria-describedby` (digabung dengan `aria-describedby` milik pemanggil). `error` juga menyetel `aria-invalid` dan tampil dengan `role="alert"`.
  - Error server per field (`attr` di `ApiError`) cukup diteruskan ke prop `error`.
- **`Select`** memakai `<select>` native (picker OS ramah sentuh). `placeholder` menambah opsi `value=""` yang terkunci bila `required`.
- **`Button`**: pill penuh, varian `primary` (hijau tua) `| secondary` (lime) `| outline` (tepi tipis, untuk batal/keluar) `| ghost | danger`. Default `type="button"`; tombol kirim form wajib `type="submit"`. `loading` mengunci tombol, menyetel `aria-busy`, dan memakai `loadingText` bila ada.
- **`Dialog` / `Sheet`** (`dialog.tsx`): modal buatan sendiri (`role="dialog"`, `aria-modal`, `aria-labelledby` dari `title` wajib), tidak memakai `<dialog>` native karena jsdom belum mendukung `showModal`. `Sheet` = `Dialog` yang menempel di bawah layar.
  - Fokus awal: elemen ber-`autoFocus` → kontrol pertama di konten → panel.
  - Tab/Shift+Tab berputar di dalam dialog. Escape, tombol "Tutup", dan ketukan latar memanggil `onClose`, kecuali `dismissible={false}` (mis. selama penyimpanan).
  - Saat ditutup, fokus kembali ke elemen pemicu dan scroll `<body>` dipulihkan.
  - Dialog bertumpuk (mis. `ConfirmDialog` di dalam `Sheet`) aman: Escape hanya menutup yang teratas.
  - Komponen terkendali: pemanggil memegang state `open`. Saat tertutup tidak ada yang dirender, jadi state form di dalamnya direset setiap kali dibuka.
- **`ConfirmDialog`**: `role="alertdialog"`, fokus awal di tombol **batal** agar Enter tidak langsung menjalankan aksi merusak. `destructive` membuat tombol konfirmasi merah. `pending` mengunci kedua tombol dan menonaktifkan Escape/latar.
- **`ListItem`** merender `<li>`; bungkus dengan `ListGroup` (kartu putih membulat, baris dipisah garis tipis). Dengan `onClick`, baris menjadi `<button>` penuh yang bisa difokus. `leading`, `title`, `subtitle`, dan `trailing` (mis. saldo) ikut menjadi nama aksesibel tombol.
- **`EmptyState`**: `<section>` berlabel judul (role `region`), `headingLevel` 2/3, ikon `aria-hidden`, slot `action`.
- **`SegmentedControl<T>`**: `role="radiogroup"` dari `<input type="radio">` native. Tab masuk satu kali ke opsi terpilih, lalu panah memindah pilihan. `hideLabel` menyembunyikan label secara visual saja.

### 7.2 Nominal rupiah (`src/utils/rupiah.ts`, `RupiahInput`)

- Nominal selalu **integer rupiah, safe integer** (D-13). Jangan memakai float.
- `formatRupiah(15000)` → `"Rp 15.000"`, dan `-2500` → `"-Rp 2.500"`. Spasi setelah `Rp` adalah **U+00A0** (no-break space) keluaran `Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR' })`. Di tes, cocokkan dengan `\u00a0`, bukan spasi biasa.
- `formatThousands(15000)` → `"15.000"` (tanpa simbol, dipakai `RupiahInput`).
- `parseRupiahInput(teks)` mengembalikan `{ ok: true, value: number | null } | { ok: false, reason: 'invalid' | 'tooLarge' }`:
  - Kosong → `value: null`. Awalan `Rp`, spasi, dan titik ribuan diabaikan.
  - Koma desimal, minus, huruf, atau `e` → `invalid`. Koma **tidak** dibuang diam-diam agar `15,5` tidak menjadi `155`.
  - Lebih dari `Number.MAX_SAFE_INTEGER` → `tooLarge`.
- **`RupiahInput`** (komponen terkendali, `value: number | null`, `onValueChange`):
  - `type="text"` + `inputMode="numeric"`, bukan `type="number"`, agar pemisah ribuan bisa ditampilkan dan `e`/`-` tidak bisa diketik. Awalan "Rp" visual saja (`aria-hidden`), jadi label sebaiknya menyebut konteksnya, mis. "Saldo awal".
  - Titik ribuan disisipkan saat mengetik, dan kursor dijaga di posisi digit yang sama.
  - Ketikan yang ditolak tidak mengubah nilai. Isian dan kursor kembali ke kondisi sebelumnya, dan `onReject(reason)` dipanggil bila diberikan, untuk menampilkan pesan.
  - Batas bawah (mis. `@Min(1)` untuk transaksi, `@Min(0)` untuk saldo awal) divalidasi di form pemanggil, bukan di komponen.
  - Papan angka dan pintasan 5rb/10rb (F05) menyusul di S2.

### 7.3 Tema dan token (`src/styles.css`)

- Token didefinisikan sekali di blok `@theme` (Tailwind 4) dan dipakai lewat nama semantik: `bg-canvas`, `bg-surface`, `text-ink`, `text-ink-muted`, `border-line`, `bg-brand`/`text-brand-ink`, `bg-accent`/`text-accent-ink`, `bg-danger`, dst. **Jangan memakai warna mentah Tailwind** (`slate`, `teal`, `red`, ...) maupun hex di komponen.
- Palet: hijau hutan tua (`brand` `#1c4a18`, tombol utama, ikon aktif, latar luar di layar lebar), krem-hijau (`canvas` `#f6f9ee`, latar layar) dengan kartu putih (`surface`), lime (`accent` `#d8f25c`, tombol sekunder, penanda aktif), orange (`warn` `#f26a21`, data/grafik; teks peringatan memakai `warn-ink`), merah (`danger`, `danger-soft` untuk status buruk).
- Kontras terukur (WCAG AA): `brand-ink` di atas `brand` 9.6:1, `accent-ink` di atas `accent` 13:1, `ink-muted` ≥ 4.9:1 di atas `canvas`/`surface`/`surface-muted`, `danger` di atas `surface` 6.6:1, tepi input `line-strong` ≥ 3:1. `warn` (orange) bukan warna teks.
- Bentuk: `rounded-control` (input, 16 px), `rounded-card` (kartu, 24 px), `rounded-sheet` (sheet/dialog, 28 px), tombol dan segmented control `rounded-full`. Bayangan hanya `shadow-card` (sangat halus). Tanpa gradasi, glassmorphism, atau kartu di dalam kartu.
- Tipografi: tumpukan font sistem (`--font-sans`, tanpa CDN). Judul layar `pageTitleClass`, angka besar memakai `BigNumber` (`font-light`).
- Kelas bersama di `src/components/ui/cx.ts`: `focusRing`, `cardClass`, `pageTitleClass`, `noticeClass` (kotak informasi/peringatan nonkritis).
- Komponen presentasi tambahan: `BigNumber` (label + angka besar + satuan + keterangan; dipakai total saldo di Akun), `StatusBadge` (pill `neutral | good | bad`; dipakai "Diarsipkan", "Perubahan disimpan", notifikasi PIN), `ListGroup` (pembungkus daftar). `BottomNav` memakai ikon garis (`nav-icons.tsx`) lewat `NavItem.icon`; penanda aktif berupa pill lime di balik ikon.
- `prefers-reduced-motion: reduce` mematikan transisi/animasi secara global di `styles.css`.

### 7.4 Layar masuk dan daftar (`src/routes/(auth)`)

- `/sign-in` dan `/sign-up` berada di bawah guard `(auth)/route.tsx` (§3.6). Keduanya memakai `AuthLayout` (`-components/auth-layout.tsx`): kolom `max-w-md` selaras `AppShell`, judul app berupa teks, form langsung terlihat, tombol utama lebar penuh, tautan peralihan masuk ↔ daftar di bawah. Tanpa tombol Google (D-25).
- Search param (`validateSearch`): `redirect` (path internal saja, `parseRedirect` di `-components/redirect.ts`; tautan peralihan ikut membawanya; setelah sukses `navigate({ href: redirect ?? '/' })`), `offline=1` (pesan `NETWORK_ERROR_MESSAGE`, `role="status"`), dan `deleted=1` (diisi Profil setelah akun dihapus → pesan "Akunmu sudah dihapus…"; menggantikan pesan offline bila keduanya ada).
- **Masuk:** satu field "Email atau username" (di-trim) + "Kata sandi" → `loginAction`. Tombol nonaktif sampai kedua field terisi. Kegagalan (`invalidCredentials`, `tooManyRequests`, jaringan) tampil sebagai satu pesan form (`role="alert"`) dari `result.message`.
- **Daftar:** email, username, nama, kata sandi → `registerAction`.
  - Username otomatis huruf kecil saat mengetik; petunjuk pola 3–30 `[a-z0-9_.]` di bawah field.
  - Validasi klien (`-components/validation.ts`) mencerminkan kontrak: email berformat, username `^[a-z0-9_.]{3,30}$`, nama 1–100 (di-trim), sandi 8–128. Dijalankan saat kirim; error per field dan fokus pindah ke field pertama yang salah; error satu field hilang saat field itu diketik.
  - Error server dipetakan per field lewat `attr` (`-components/register-errors.ts`): `emailTaken` → email, `usernameTaken` → username (keduanya bisa muncul sekaligus), `matches`/panjang → pesan konteks field. Error tanpa `attr` (429, 5xx, jaringan) tampil sebagai pesan form.
- Kirim ganda dicegah dengan ref (`submittingRef`), bukan hanya state, karena dua event submit dalam satu tick belum melihat state baru. Tombol memakai `loading` (`aria-busy`) dan tetap terkunci sampai navigasi.
- `PasswordField` (TextField + tombol tampil/sembunyikan sandi, `aria-pressed`, target sentuh 44 px). Tes: `test/routes/auth`; `data-testid` `identifier-input`, `password-input`, `submit-button` dipakai tes rute dan dipertahankan.

### 7.5 Beranda (`/`, `src/routes/(authenticated)/-components/`)

Inti produk (PRD §8): **B_h hari ini adalah angka terbesar di layar**, berwarna status, dan mencatat transaksi cukup satu ketukan dari sini.

- **Urutan layar:** sapaan (`h1` "Halo, {nama}") → kartu batas harian → catatan riwayat belum lengkap (bila ada) → saran → pengingat tagihan → ringkasan kemarin → target utama → total saldo → lima transaksi terakhir → tautan **Laporan** (`/reports`) → tombol **Catat** mengambang. Akun dan Kategori dibuka dari Profil (D-37) dan dari tautan "Kelola akun" di kartu saldo.
- **Kartu opsional** (saran, pengingat tagihan, ringkasan kemarin, target utama) tidak menahan kartu batas harian dan tidak memakai kerangka: selama memuat, bila gagal, atau tanpa data, kartu tidak dirender. Hanya kartu batas harian, saldo, dan transaksi terakhir yang punya keadaan gagal dengan "Coba lagi".
- **Kartu batas harian** (`daily-limit-card.tsx`), dari `useDailyLimit()` (§7.5.1):
  - `Rp` kecil + B_h besar (`font-light`, mengecil menurut panjang angka) berwarna status D-02: hijau = `good` "Aman", kuning = `warn` "Waspada", merah = `bad` "Melewati batas". Warna lewat `STATUS_STYLE` (`components/budget/status.ts`) dan `StatusBadge`; teks kuning memakai `warn-ink` (kontras).
  - Batang tipis terpakai/B_h (dekoratif, `aria-hidden`); di bawahnya "Terpakai hari ini" dan "Sisa hari ini" (negatif menjadi "Lewat batas" berwarna `danger`), lalu "Sisa dana periode … , N hari lagi".
  - `projected` (periode berjalan belum ada di server): lencana "Perkiraan" dan kalimat penjelas. B_h 0 (dana fleksibel habis) mendapat kalimat tersendiri.
  - **Perbandingan rencana awal (F07-2, D-05):** di bawah terpakai/sisa, "Rencana awal Rp X/hari." lalu "Hari ini Rp Y lebih tinggi dari rencana.", "… lebih rendah dari rencana.", atau "Hari ini sesuai rencana." (`data-testid="plan-comparison"`). `X = view.initialPlan` (floor(F / totalDays) dari engine), `Y = |view.limit − view.initialPlan|`. Arah ditulis dengan kata; warna (`brand` / `warn-ink`) hanya penguat. Angka ikut sumber kartu yang aktif (lokal, proyeksi, atau server).
  - **Tanpa pemasukan** (`budget` null atau `income` null, F02-4): kartu "Isi pemasukan untuk melihat batas harian" dengan tombol "Lanjutkan penyiapan" → `/onboarding`. Pencatatan tetap bisa.
  - Memuat: kerangka berdenyut (`role="status"`). Gagal (anggaran, kategori, atau riwayat belum pernah termuat): "Batas harian belum bisa dimuat" + "Coba lagi".
- **Total saldo** (`balance-summary.tsx`): saldo awal + transaksi lokal per akun aktif lewat `accountBalances` (cermin + antrean), jadi berubah seketika setelah mencatat dan tetap benar offline. Selama riwayat belum terbaca, saldo server (`account.balance`) dipakai. Tanpa akun aktif: ajakan "Tambah akun pertama". Data akun dari cache diberi catatan.
- **Riwayat belum lengkap:** `useHistoryReady()` membaca kv `sync.transactions.initialPulled`. Selama `false` (perangkat baru, tarikan pertama belum selesai) Beranda menampilkan catatan bahwa saldo dan batas harian masih bisa berubah, karena keduanya dihitung dari riwayat lokal.
- **Fallback `GET /daily-limit` (T7, A-S3-3):** `useServerDailyLimit({ enabled: !historyReady && online })` (§5.3). Hasilnya dipakai hanya bila fallback aktif **dan** `dailyLimit.date` = `today` sesi (zona server dan sesi bisa beda dekat tengah malam, D-06). Kartu lalu memakai seluruh angka dari DTO yang sama (`limit`, `remainingToday`, `remainingPeriod`, `status`, `initialPlan`, `daysLeft`, `spentToday`; `projected: false`), tidak dicampur angka lokal, dengan catatan "Menyinkronkan riwayat transaksi, angka dari server. Catatan yang belum terkirim belum dihitung."; catatan Beranda menjadi "… saldo bisa berubah." (saldo tetap lokal).
  - Pilihan kartu (kerangka / galat / kartu / "Isi pemasukan") tetap dari `useDailyLimit()`; server hanya mengganti angka. 404/400 server (tanpa anggaran/`income`) diabaikan, jadi onboarding otomatis dan kartu "Isi pemasukan" tidak berubah. Server galat atau belum menjawab → angka lokal tanpa pesan galat.
  - Begitu `initialPulled` menjadi `true`, fallback mati dan kartu langsung memakai angka lokal pada elemen yang sama (tanpa kerangka). Offline atau riwayat siap: tidak ada request `/daily-limit`.
- **Pengingat tagihan (F08-3, K-S3-6a, `upcoming-bills-card.tsx`):** `useUpcomingRecurring({ days: 7 })`, hanya `remind === true` (BE: tagihan tetap, `daysUntil ≤ 2`; FE tidak menghitung jadwal), urut `dueOn` lalu `name`, maksimal 3. Butir "<nama> · Rp X · hari ini/besok/2 hari lagi"; judul "Tagihan segera jatuh tempo", tautan "Kelola" → `/recurring`, `section` berlabel "Pengingat tagihan". Tidak dirender bila offline, galat, atau tanpa butir `remind` (bukan informasi kritis).
- **Saran (F09, `advice-card.tsx`):** `useAdvice({ today, enabled: online })` (§5.4). Tanpa saran, offline tanpa data, atau gagal → tidak tampil. Umpan balik "Berguna" / "Tidak berguna": `aria-pressed` mengikuti nilai tersimpan (tanpa pembaruan optimis) dan pilihan terpilih juga bercentang; selama mengirim kedua tombol terkunci; sukses → "Terima kasih, pilihanmu tersimpan." (`role="status"`); gagal → `getAdviceErrorMessage` + "Pilihanmu belum tersimpan." (`role="alert"`). Menekan pilihan yang sudah tersimpan tidak mengirim apa pun.
- **Ringkasan kemarin (`yesterday-summary.tsx`):** hanya bila `usePushActive() === false` (§4.12) dan online, dari `useServerDailyLimit({ enabled, date: kemarin })` dan hanya bila `date` respons = kemarin. "Terpakai Rp X dari batas Rp Y, sisa/lewat Rp Z." dari `spentToday`, `limit`, `remainingToday` snapshot. 404 `snapshotNotFound`, galat lain, atau push aktif/belum diketahui → tidak tampil.
- **Target utama (`primary-goal-card.tsx`):** `useGoals` + `findPrimaryGoal` (cache IndexedDB saat offline). Tabungan "X% Rp disimpan dari Rp target"; batas belanja "X% terpakai dari batas Rp C" (boleh > 100%, bilah dipotong 100%). Warna bilah dan lencana "Waspada"/"Melewati batas" dari `#/lib/goals/status` (§5.1), sama dengan layar Target. Tanpa target utama → ajakan ke `/goals`.
- **Transaksi terakhir (`recent-transactions.tsx`):** `useTransactionsView()` tanpa filter (kueri yang sama dengan saldo dan U), lima baris pertama, dikelompokkan `groupByDay`/`dayLabel` dengan isi baris yang sama dengan Riwayat (tanpa total keluar per hari karena hari bisa terpotong). Baris tidak bisa dibuka; "Lihat riwayat" → `/transactions`. Kosong → "Belum ada transaksi. Catat yang pertama lewat tombol Catat."; gagal baca perangkat → pesan + "Coba lagi".
- **Catat (F05-3):** tombol pill hijau tua "Catat" (`aria-label` "Catat transaksi") menempel di atas navigasi bawah (`sticky`, mengikuti safe area) dan membuka `RecordSheet`: `Sheet` berisi `TransactionForm` (§7.9).
  - Akun dan kategori dari `useAccounts`/`useCategories` (cache perangkat saat offline); `lastUsedAccountId`/`lastUsedCategoryId` dari `findLastUsed` (waktu dibuat terbaru; transfer, penyesuaian, dan yang terhapus diabaikan).
  - Simpan = `recordTransaction(input)` (§4.10): hanya menulis ke outbox lalu menutup sheet, tanpa menunggu jaringan. Gagal menulis → pesan di form. Tanpa akun aktif, sheet menjelaskan dan menautkan ke `/accounts`.
  - Sheet hanya dirender saat terbuka, jadi isian dan pesan galat bersih di setiap pembukaan.
  - **Jatah habis (F06-4):** `RecordSheet` meneruskan `useEnvelopeUsage().exhaustedCategoryIds` ke `TransactionForm` (§7.9); tetap jalan offline.
  - **Jumlah ketukan:** setelah nominal, kategori (1) + Simpan (2). Dengan pintasan 5rb–50rb, total 3 ketukan dari Beranda terbuka. Dicek di `test/routes/home`.
- **`?aksi=catat` (F05-7):** `validateSearch` menerima hanya `aksi: 'catat'` (nilai lain dibuang). Beranda membuka sheet lalu `navigate({ to: '/', search: {}, replace: true })` supaya muat ulang atau tombol kembali tidak membukanya lagi. Berfungsi dari shortcut PWA (§4.2), juga offline karena hanya membaca penyimpanan lokal. Tujuan `/?aksi=catat` setelah login tetap dihormati (guard menyimpannya di `redirect`).
- **Onboarding otomatis sekali (D-33, K-7a):** `useAutoOpenOnboarding` mengalihkan (`replace`) ke `/onboarding` bila **online**, anggaran berasal dari **server** dan `null` (belum pernah ada), serta kv `onboarding.dismissed` belum `true`. Penanda sesi tab (`sessionStorage` `batas-harian:onboarding-auto-opened`) menjaga "sekali": kembali dari onboarding tanpa menyelesaikannya tidak melempar lagi. Form catat yang sedang dibuka (mis. dari shortcut) menghabiskan jatah itu tanpa mengalihkan. Anggaran dari cache tidak memicu (onboarding online-saja, A-14). Rute dipanggil lewat `navigate({ href: '/onboarding' })`, bukan `to`, karena rute itu baru masuk `routeTree.gen.ts` saat integrasi (G4).

#### 7.5.1 `useDailyLimit()` (`src/lib/daily-limit/`)

- Menggabungkan `useBudget` (FE-5), `useCategories`, `useTransactionsView` (cermin + overlay, §4.10), dan target utama; zona waktu dan `periodStartDay` dari sesi (`authStore.user`, tersimpan di cache perangkat untuk buka offline). Mengembalikan `{ today, budget, view, spending, isPending, isError, refetch }`:
  - `period = resolveBudgetPeriod(...)`; `spending = flexibleSpending(rows, categories, { periodStart: period.start, today })`; `view = computeDailyLimitView(...)` (§5.1). Dihitung ulang setiap anggaran, target, atau transaksi berubah, termasuk transaksi yang masih di antrean.
  - **Target** (`['goals']`, kunci query yang sama dengan `useGoals`) selalu diambil saat online agar cache perangkat terisi, tetapi hanya dipakai bila periode perlu diproyeksikan (`projected`): `S` dihitung ulang dari target utama (K-6). Dalam periode berjalan `F` = `budget.flexibleFund` terkunci. Proyeksi offline tanpa target di cache (galat) dihitung tanpa target; angkanya tetap berlabel "Perkiraan".
  - **Periode habis sementara data anggaran lama:** bila `projected` dan online, anggaran diambil ulang (server membuat periode baru dengan menyalin periode terakhir, F02-5); hasilnya menggantikan proyeksi.
  - `isError` hanya bila kueri belum pernah punya data (gagal ambil ulang dengan data lama bukan galat tampilan).
- **Tengah malam:** `useToday(timeZone)` (`today.ts`) menghitung tanggal lokal lewat `toLocalDate` engine dan memasang `setTimeout` sampai tengah malam lokal berikutnya (`msUntilNextLocalDay`, hari dianggap 24 jam; zona Indonesia tanpa DST). Saat timer berbunyi tanggal dihitung ulang dan timer dipasang lagi. `visibilitychange` ke `visible` juga menghitung ulang, karena peramban menahan timer di tab latar atau saat perangkat tidur. Efeknya: N berkurang, `s` hari kemarin menjadi `U_prev`, B_h dihitung ulang tanpa memuat ulang halaman.
- **Tes:** `test/lib/daily-limit` (tanggal lokal per zona, timer tengah malam dengan fake timers, kombinasi sumber data, proyeksi, galat, kueri server dan cache kv) dan `test/routes/home` (Beranda utuh dengan IndexedDB palsu dan API yang selalu gagal: simpan offline mengubah sisa, status, dan saldo seketika; `?aksi=catat`; kartu tanpa pemasukan; perkiraan; onboarding otomatis; perbandingan rencana awal; fallback server dan peralihannya ke lokal; pengingat tagihan; chip "Jatah habis"; saran dan umpan balik; target utama termasuk status batas belanja yang sama dengan layar Target; transaksi terakhir; ringkasan kemarin; urutan kartu).

### 7.6 Layar akun / dompet (`/accounts`, F04)

- **Rute:** `src/routes/(authenticated)/accounts/index.tsx` → `AccountsPage` (`-components/accounts-page.tsx`). Form tambah/ubah adalah `Sheet` (`-components/account-form-sheet.tsx`), bukan rute terpisah.
- **Kode data** (`src/lib/accounts/`): `api.ts` (`fetchAccounts`, `createAccount`, `updateAccount`, `sortAccounts`, tipe `AccountInput`/`AccountPatch`), `queries.ts` (`useAccounts`, `useCreateAccount`, `useUpdateAccount`; query key `['accounts']`), `form.ts` (`validateAccountForm`, `diffAccount`, `toAccountFormErrors`), `icons.tsx`, `account-types.ts`.
- **Satu GET untuk semua tampilan:** `GET /accounts?status=all&isPaginate=false&orderBy=createdAt:ASC` dipanggil sekali; pemisahan aktif/diarsipkan dan total saldo dihitung di klien, sehingga satu cache IndexedDB melayani kedua tampilan. Total saldo = jumlah saldo akun **aktif**; saldo dihitung lokal dari transaksi (lihat "Akun S2" di akhir bagian ini), bukan lagi `openingBalance`.
- **Offline (A-11): baca-saja dari cache, mutasi dinonaktifkan.**
  - Setiap GET sukses mengganti isi store `accounts` (`replaceAll`); gagal menulis cache tidak menggagalkan tampilan.
  - `fetchAccounts` membaca cache bila `navigator.onLine === false` **atau** request tidak mendapat respons terstruktur (`ApiError.isNetworkError()`). Error terstruktur (4xx/5xx) dilempar dan tampil sebagai state error dengan "Coba lagi", bukan diam-diam diganti cache.
  - Hasil query `{ accounts, source: 'network' | 'cache' }`. Mutasi hanya aktif bila `online && source === 'network'`; selain itu tombol tambah nonaktif dengan pesan (`role="status"`, `aria-describedby`) dan baris tidak bisa diketuk.
  - Query memakai `networkMode: 'always'` (tanpa itu TanStack menunda query offline dan cache tak pernah dibaca). Pemuatan ulang saat koneksi kembali dipicu hook lewat `useOnlineStatus`, **bukan** `refetchOnReconnect`: `onlineManager` TanStack menganggap aplikasi online sejak awal, jadi tab yang dibuka saat offline tidak memicu refetch pada event `online` pertama.
  - Setelah mutasi sukses, respons server disisipkan ke cache query (`setQueryData`) dan IndexedDB (`put`); tidak ada GET ulang.
- **Form:** nama (1–50, di-trim), tipe (`SegmentedControl` tunai/bank/e-wallet), saldo awal (`RupiahInput`, integer ≥ 0), ikon (radio grid `IconPicker`).
  - Ikon form baru mengikuti tipe sampai pengguna memilih ikon sendiri.
  - `PATCH` hanya mengirim field yang berubah (`diffAccount`); tanpa perubahan, form menutup tanpa request. Saldo awal tetap bisa diubah setelah ada transaksi (D-34); petunjuk di form menyarankan "Koreksi saldo".
  - Error server dipetakan per field lewat `attr` + peta `src/lib/errors` (mis. 409 `accountNameTaken` di `name`); sisanya pesan umum.
- **Arsip:** dari form ubah, "Arsipkan akun" / "Buka arsip" membuka `ConfirmDialog`, lalu `PATCH { archived }`. Akun arsip tidak dijumlahkan di total dan tersembunyi sampai toggle "Tampilkan diarsipkan (n)" dinyalakan. Hapus akun permanen ada di form ubah (lihat "Akun S2"); arsip tetap jalur untuk akun yang punya transaksi.
- **Set ikon** (`ACCOUNT_ICONS`): `wallet`, `cash`, `bank`, `card`, `ewallet`, `coins`, `safe`, `briefcase`, `home`, `chart`. Nilai `key` tersimpan di server (`AccountDto.icon`, pola `^[a-z0-9-]{1,32}$`), jadi **jangan mengubah atau menghapus key yang ada**; hanya boleh menambah. Key tak dikenal digambar sebagai ikon dompet. `icons.test.tsx` menjaga keunikan dan kecocokan pola BE.

#### Akun S2: saldo lokal, koreksi saldo, transfer, hapus akun (F04-3/4/5)

- **Saldo (`src/lib/accounts/balances.ts`):**
  - `resolveBalances(accounts, rows, initialPulled)` (murni): bila `initialPulled` (kv `sync.transactions.initialPulled`) dan daftar transaksi sudah terbaca, saldo = `accountBalances` (§4.10, cermin + overlay outbox, jadi ikut transaksi yang belum tersinkron). Selain itu `AccountDto.balance` dari server (cermin belum lengkap, jadi tidak dipakai).
  - Hook: `useInitialPulled()` (baca kv, diperbarui saat `kv` berubah) dan `useAccountBalances(accounts)` (+ `useTransactionsView()`). Layar Akun memakainya untuk baris, total saldo, panel detail, dan koreksi saldo. Saldo berubah seketika setelah mencatat tanpa jaringan.
- **Panel akun:** mengetuk baris membuka `AccountDetailSheet` (saldo, "Koreksi saldo", "Ubah akun"). Baris selalu bisa diketuk karena koreksi saldo berjalan offline; "Ubah akun" (form ubah/arsip/hapus) tetap butuh `online && source === 'network'` (A-11). Halaman memegang satu `Panel` aktif (`detail | form | adjust | transfer`); akun dirujuk lewat id agar saldo di panel hidup.
- **Koreksi saldo (`adjustment.ts`, `AdjustBalanceSheet`):** pengguna mengetik saldo nyata (papan angka); `planAdjustment(tercatat, nyata)` → `income` bila nyata lebih besar, `expense` bila lebih kecil, nominal = selisih mutlak, `null` bila sama. `recordAdjustment` menulis satu transaksi `source: 'adjustment'` (tanpa kategori/tujuan, `note: 'Koreksi saldo'`, `occurredOn` = hari ini di zona waktu sesi) lewat `recordTransaction` (outbox, offline). Papan angka menyatakan 0 sebagai `null`, jadi sheet membedakan "belum diisi" dari "saldo 0" lewat flag `touched`. Penyesuaian tidak masuk U (D-10).
- **Transfer (`src/components/transactions/transfer-form.tsx`, `transfer-values.ts`; `TransferSheet`):** `TransferForm` presentasional (dari, ke, nominal lewat `AmountDisplay` + `RupiahKeypad`, tanggal + catatan dilipat di "Detail"). Dua akun aktif → tujuan terisi otomatis; akun asal tidak ditawarkan sebagai tujuan; mengganti asal ke akun yang sudah jadi tujuan mengosongkan tujuan. `validateTransferForm` → `TransactionDraft` `type: 'transfer'`, `source: 'manual'`, `categoryId: null` (sisi klien dari `transferInvalid`). `onSubmit` menerima draf tanpa `occurredAt`; `TransferSheet` memanggil `recordTransaction` (outbox, offline) dan menutup sheet; kegagalan menulis ke IndexedDB tampil lewat prop `error`. Tombol "Transfer antar akun" nonaktif bila akun aktif < 2. `TransferForm` belum diekspor dari `components/transactions/index.ts`; impor langsung dari `transfer-form`.
- **Hapus akun (F04-5):** `deleteAccount` → `DELETE /accounts/:id` (204), `useDeleteAccount` (hapus dari snapshot query dan cache IndexedDB). Tombol "Hapus akun" ada di bawah "Arsipkan akun" pada form ubah, dengan `ConfirmDialog` destruktif. Nonaktif bila offline atau ada operasi outbox yang merujuk akun (`listLocallyReferencedAccountIds`: operasi terbuka dan `conflict`/`rejected` yang belum ditutup, akun asal maupun tujuan; hook `useLocallyReferencedAccountIds`, nonaktif selama masih dibaca). **409 `accountHasTransactions`** → pesan "Akun punya transaksi, arsipkan saja." di bawah tombol; jalur arsip yang ada tetap dipakai. Error lain lewat `toAccountFormErrors`. Karena tombstone transaksi disimpan permanen (A-23), akun yang pernah bertransaksi selalu menjawab 409; hapus hanya berhasil untuk akun yang belum pernah dipakai.
- **`today.ts` (`lib/accounts`):** `localDateIn(timeZone, now)` dan `resolveTimeZone` (zona sesi, bila kosong zona perangkat). `localDateIn` sama dengan `lib/daily-limit/today.ts` (§7.5.1); satukan saat integrasi.
- **Tes:** `test/lib/accounts/{balances,adjustment,local-references,api}.test.ts`, `test/components/transactions/transfer-{values,form}.test.ts(x)`, `test/routes/accounts/accounts-page.test.tsx` (saldo lokal, koreksi offline, transfer offline, hapus 204/409/404/terkunci). Event `offline` membuat `onlineManager` TanStack menahan mutasi tes berikutnya; `afterEach` memanggil `onlineManager.setOnline(true)`.

### 7.7 Layar kategori (`/categories`, F06)

- **Rute** `src/routes/(authenticated)/categories/index.tsx` (+ `-components/`). Data di `src/lib/categories/`: `api.ts` (`loadCategories`, `createCategory`, `updateCategory`, `setCategoryArchived`), `queries.ts` (`useCategories`, `useSaveCategory`, `useArchiveCategory`), `group.ts` (pemisahan per `kind`, urut nama), `form.ts` (validasi klien, `buildPatch`), `errors.ts`.
- **Tidak ada tombol hapus** (K-3): hanya arsip / buka arsip lewat `PATCH { archived }` dari sheet ubah.
- **Pengambilan data:** satu `GET /categories?status=all&isPaginate=false` (`limit` BE maksimal 100 dan jumlah kategori per pengguna kecil). Aktif/diarsipkan disaring di klien (toggle "Tampilkan yang diarsipkan"), jadi toggle tetap bekerja offline.
- **Cache dan offline (A-11):** GET sukses menimpa store `categories` (`replaceAll`). Gagal karena **jaringan** dan store tidak kosong → daftar dari IndexedDB (`source: 'cache'`), layar **baca-saja** (tombol Tambah nonaktif, baris tidak bisa diketuk, catatan "Mode baca-saja"). Store kosong → layar error dengan "Coba lagi". Error server (4xx/5xx) tidak jatuh ke cache.
  - `networkMode: 'always'` dan `retry: false` agar fungsi query jalan saat `navigator.onLine === false` dan kegagalan jaringan tidak diulang tiga kali. Saat koneksi kembali sementara data masih dari cache, daftar diambil ulang otomatis.
  - Mutasi tidak diantrekan: kegagalan jaringan tampil sebagai pesan di sheet. Sukses → respons ditulis ke IndexedDB dan cache query, tanpa GET ulang.
- **`kind` dan batas harian (BR-2):** daftar dibagi "Fleksibel" (dihitung dalam batas harian) dan "Tetap" (tagihan rutin, tidak dihitung), masing-masing dengan kalimat bantu yang juga muncul di form. BE menyemai 11 kategori bawaan saat registrasi (6 fleksibel, 5 tetap, D-23).
- **Jatah bulanan** (`monthlyLimit`) opsional untuk kedua jenis: kosong dikirim `null`, harus integer ≥ 1. Sejak Sprint 2 nilai ini adalah **jatah default untuk periode berikutnya** (D-11); jatah periode berjalan diatur di layar Anggaran (§7.14). Validasi Σ jatah ≤ F ada di layar Anggaran.
- **Ubah:** `PATCH` hanya berisi field yang berubah; tanpa perubahan, sheet menutup tanpa API.
- **Error:** 409 `categoryNameTaken` → field nama (walau `attr` kosong); error validasi BE dipetakan per field lewat `src/lib/errors/map.ts`; jaringan → `NETWORK_ERROR_MESSAGE`. Keadaan kosong (akun lama/uji tanpa kategori) → `EmptyState` dengan aksi tambah.

### 7.8 Halaman Profil (`/profile`, `src/routes/(authenticated)/profile`, `src/lib/profile`)

- Satu kolom: **Akun** (nama, username, email read-only), **Preferensi** (zona waktu, tanggal mulai periode), **Sesi** (Keluar), **Zona berbahaya** (Hapus akun). Aksinya: `signOutAction` dan `deleteAccountAction` (§3.2).
- Formulir mengirim `PATCH /me` hanya dengan field yang berubah (`diffProfile`), dinormalisasi seperti BE (trim nama; username trim + huruf kecil). Error server dipetakan per field lewat `attr` (`usernameTaken` selalu ke field username), sisanya pesan umum (`mapProfileError`).
- **Kelola data** (`-components/manage-links.tsx`): tautan Akun keuangan (`/accounts`), Kategori (`/categories`), Transaksi berulang (`/recurring`), Laporan (`/reports`), Notifikasi (`/profile/notifications`), masing-masing dengan teks bantu. Layar ini tidak punya slot di navigasi bawah (K-12, T8).
- **Keluar / hapus akun** melepas langganan Web Push perangkat ini lebih dulu (`releasePushOnSignOut` / `releasePushOnAccountDeleted`, §4.12).
- Zona waktu: Asia/Jakarta, Asia/Makassar, Asia/Jayapura di atas, lalu `Intl.supportedValuesOf('timeZone')` (tanpa dukungan Intl hanya tiga zona Indonesia). Tanggal mulai periode 1–31 dengan keterangan clamp D-06 dan catatan "berlaku untuk periode berikutnya" (A-6; logika efeknya di S2/S3).
- **Zona waktu berlaku besok (D-06, kontrak sprint3 §5):** `PATCH /me { timezone }` tidak mengubah `user.timezone`; respons membawa `pendingTimezone: { timezone, effectiveOn } | null`. Seluruh FE tetap memakai `user.timezone` sesi (`useToday`, batas harian, `occurredAt`); zona berpindah hanya setelah worker server menerapkannya dan profil diambil ulang.
  - Pemilih zona menampilkan zona _pilihan_ = `pendingTimezone?.timezone ?? timezone` (`chosenTimezone`, `lib/profile/form.ts`) dan `diffProfile` membandingkan dengan nilai itu, sehingga memilih zona efektif lewat formulir biasa menghapus pending. Teks bantu "Perubahan zona waktu berlaku mulai besok."
  - Bila ada pending: catatan "Zona waktu akan berganti ke <label zona> mulai <Rabu, 23 Desember 2026>." (`timeZoneLabel`, `formatLongDate` di `lib/profile/timezones.ts`; diformat di UTC agar `LocalDate` tidak bergeser) dan tombol **Batalkan** (`PATCH { timezone: user.timezone }`, nonaktif offline). Catatan tetap tampil offline (dari sesi/cache). Respons sukses dipasang ke cache query `['me']` dan sesi (`updateSessionUser`, §3.2).
  - **Muat ulang profil** (`lib/profile/pending-timezone.ts`, dipasang sekali oleh `AuthProvider`): `isPendingTimezoneDue(user, now)` = `effectiveOn ≤` hari ini menurut zona sesi. Pemicu: saat dipasang, status sesi berubah menjadi `authenticated` (buka aplikasi, masuk, kembali dari offline), dan `visibilitychange` → `visible`; rotasi token dan polling bukan pemicu. Syarat: `authenticated`, online, pending jatuh tempo. Lalu `GET /me` (single-flight) → `updateSessionUser` → `useToday` dan batas harian pindah zona. Gagal diabaikan (dicoba pada pemicu berikutnya); respons yang sama (worker belum menerapkan) tidak mengubah sesi.
- Halaman menampilkan profil dari store sesi dan menyegarkannya dari `GET /me` saat dibuka (online dan masih ada pengguna di store). Isian yang belum disentuh ikut diperbarui; isian yang sedang diedit tidak ditimpa. Offline: baca-saja; simpan, keluar, dan hapus akun dinonaktifkan.
- Setelah keluar atau hapus akun, dokumen dimuat ulang penuh ke `/sign-in` (`profileNavigation.toSignIn`) agar seluruh state memori terbuang; hapus akun menambahkan `?deleted=1`. Kueri `/me` dinonaktifkan begitu pengguna hilang dari store: cache query dikosongkan saat sesi berakhir, dan pengambilan ulang tanpa token akan menghasilkan 401 yang memicu pengalihan `?redirect=/profile`, menimpa pengalihan keluar.

### 7.9 Komponen form transaksi (`src/components/ui`, `src/components/transactions`)

Pola "catat dalam 3 ketukan" (PRD §8, A-24): nominal diisi lewat papan angka di layar,
bukan keyboard OS; setelah nominal, **kategori (1) + Simpan (2)** cukup untuk mengirim.
Pintasan 5rb/10rb/20rb/50rb mengisi nominal dengan satu ketukan, sehingga dari form
kosong pun cukup 3 ketukan (pintasan, kategori, Simpan).

`src/components/ui/` (generik, dipakai ulang oleh transfer dan koreksi saldo):

| Komponen                     | Fungsi                                                                                                                                                                                                                                                                                                                                                                                                         |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `RupiahKeypad`               | Papan angka 1–9, `000`, 0, hapus. Terkendali (`value: number \| null`, `onValueChange`). Logika murni di `rupiah-keys.ts` (`appendRupiahDigits`, `deleteRupiahDigit`) memakai `parseRupiahInput`: tanpa nol di depan, hasil > `MAX_SAFE_INTEGER` ditolak (`onReject`), 0 dinyatakan `null`. Semua tombol `type="button"` agar tidak mengirim form pembungkus; `touch-manipulation` menghapus jeda ketuk ganda. |
| `AmountDisplay`              | Nominal besar di tengah (`role="status"`, dibacakan sopan karena tidak ada kolom isian). Ukuran font mengecil menurut panjang angka.                                                                                                                                                                                                                                                                           |
| `ChoiceGroup` / `ChoiceChip` | Pilihan tunggal berupa chip, dibangun dari `<input type="radio">` native (panah, satu Tab per grup). Dipakai `CategoryChips` dan `AccountPicker`.                                                                                                                                                                                                                                                              |
| `StatusBadge`                | Tone baru `warn` (status kuning D-02): `bg-warn-soft text-warn-ink`.                                                                                                                                                                                                                                                                                                                                           |

`src/components/transactions/`:

- `AmountShortcuts`: chip lime; menimpa (bukan menambah) nominal. Nama aksesibel memuat nominal penuh.
- `CategoryChips`: kategori aktif; yang terakhir dipakai paling depan (**tidak** dipilih otomatis,
  agar kategori tidak salah tanpa disadari), fleksibel di atas, tagihan tetap (`fixed`) di bawah
  dengan label "Tagihan tetap". Kategori terarsip hanya muncul bila sedang terpilih (edit).
  `exhaustedCategoryIds?: ReadonlySet<string>` (juga prop `TransactionForm`) menambah label teks
  "Jatah habis" pada chip (ikut nama aksesibel, bukan hanya warna); chip tetap bisa dipilih (F06-4).
- `AccountPicker`: chip beserta ikon akun. Akun awal dari `resolveDefaultAccountId` (akun
  terakhir dipakai bila aktif, selain itu akun aktif pertama), dihitung saat render sehingga ikut
  data akun yang baru termuat.
- `TransactionForm` (presentasional): `onSubmit(input: TransactionInput)`, mode Pengeluaran/Pemasukan.
  Pemasukan tanpa kategori (K-8a), `categoryId: null`. `source: 'manual'`, `toAccountId: null`.
  Tanggal (default `today`, batas sampai besok dan sejak 2000-01-01) dan catatan (≤ 200, di-trim,
  kosong → `null`) dilipat di "Detail"; bagian itu membuka sendiri bila galatnya ada di dalamnya.
  `occurredAt` = waktu perangkat saat Simpan, ISO 8601 ber-offset perangkat
  (`toOffsetIso` dari `lib/transactions/time`); saat mengubah transaksi (`initial`) `occurredAt` asli dipertahankan.

Kirim ganda dicegah dengan ref (pola S1) dan form terkunci sampai promise `onSubmit` selesai.
Kontrak untuk pemanggil: `onSubmit` tidak boleh melempar (tangani galatnya sendiri, tampilkan
lewat prop `error`) dan sebaiknya baru selesai setelah layar berpindah, supaya ketukan ganda
tidak terkirim dua kali.

Props yang disediakan untuk FE-7/FE-8: `lastUsedAccountId`, `lastUsedCategoryId` (pemanggil
membacanya dari transaksi terbaru), `initial` (edit), `submitLabel`, `error`, `now` (tes).
Form belum menangani `transfer`/`adjustment`; keduanya punya layar sendiri (FE-12).

Validasi sisi klien (§3.6): nominal wajib, akun wajib, kategori wajib untuk pengeluaran, tanggal
valid `YYYY-MM-DD` dan ≤ hari ini + 1 (`occurredOnInFuture` di server), catatan ≤ 200.

Tes: `pnpm test -- test/components/transactions test/components/ui`.

### 7.10 Komponen form anggaran dan target (`src/components/budget/`)

Semua presentasional dan terkontrol: data masuk lewat props, perubahan keluar lewat
callback, tanpa query/mutasi. Halaman (FE-9 onboarding, FE-10 target) yang memegang state,
menyimpan, dan memetakan error server per `attr` ke prop `errors`.

| Modul               | Fungsi                                                                                                                                                                                                                                        |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `IncomeForm`        | Isian pemasukan P (`income: number \| null`).                                                                                                                                                                                                 |
| `FixedItemsEditor`  | Tagihan tetap. Saran = kategori `fixed` aktif (D-23) yang dicentang; nominal per butir, tagihan bebas (`categoryId: null`, A-26), `dueDay` 1–31 opsional, total T berjalan. Maks 50 butir. State memuat/gagal/kosong untuk saran.             |
| `GoalForm`          | Jenis (tabungan/batas belanja), nama, X, terkumpul, tenggat (`<input type="date">`, `min` = hari ini), serta pratinjau "Perlu menabung Rp … / bulan" dan penolakan BR-5 "Maksimal Rp … per bulan". `lockType` untuk mengubah target yang ada. |
| `BudgetSummaryCard` | B_h dan F sebagai angka besar, rincian P − T − S, warna status D-02 (hijau/kuning/merah), label "Perkiraan" (`projected`), state memuat dan "belum ada pemasukan".                                                                            |
| `NominalField`      | `RupiahInput` yang menjelaskan ketikan ditolak (koma, huruf, terlalu besar).                                                                                                                                                                  |

Fungsi murni di folder yang sama (diekspor lewat `index.ts`):

- `validateFixedItems(drafts)` → `FixedItemInput[]` + total, atau error per baris (`byKey`) / umum (`form`).
  `toFixedItemDrafts(dto[])`, `toggleSuggestion`, `fixedSuggestions`, `newFixedItemDraft`, `sumFixedItems`.
- `previewGoal(values, context)` memakai engine `savingsNeed` + `flexibleFund` (tidak pernah melempar;
  `null` bila isian belum cukup). BR-5 dilewati bila `income` null (A-20).
- `validateGoalForm(values, context)` → `GoalCreateInput` atau `GoalFormErrors`
  (`name`, `targetAmount`, `savedAmount`, `deadline`, `form`). Memblokir target yang ditolak BR-5
  dan tenggat sebelum `today`.

`context` pratinjau: `{ income, fixedTotal, today, periodStartDay }`. `today` dikirim dari luar
(engine tanpa jam sistem), dihitung dari zona waktu sesi.

Catatan kontrak: BE memformat error validasi butir tagihan dengan `attr` berindeks
(`fixedItems[i].field`, indeks mengacu ke urutan kiriman). `mapBudgetError` (§5.1) mengubahnya
menjadi kunci `fixedItems[i][field]` untuk prop `errors` editor; error `fixedItems` tanpa indeks
(total di atas safe integer) menjadi `fixedItemsTotal`.

### 7.11 Layar Riwayat transaksi (`/transactions`, F05-5, `src/routes/(authenticated)/transactions/`)

| File (`-components/`)   | Isi                                                                                                              |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `transactions-page.tsx` | Halaman: filter, daftar per hari, state kosong/memuat/galat/offline, "Tampilkan lebih banyak", aksi panel baris. |
| `transaction-row.tsx`   | Satu baris (`ListItem` + `SyncStateBadge`) dan panel tindakan `conflict`/`rejected` sebagai `<li>` tersendiri.   |
| `transaction-sheet.tsx` | Sheet ubah (`TransactionForm` dengan `initial`) dan hapus (`ConfirmDialog`); ringkasan baca-saja untuk transfer. |
| `history-values.ts`     | Murni: `groupByDay`, `takeDays`, `dayLabel`, `todayIn`, `formInitialOf`, `rowTitle`, `rowSubtitle`.              |

- **Data:** `useTransactionsView(filter)` (cermin + overlay outbox, `networkMode: 'always'`) sehingga layar bekerja penuh offline. Akun dan kategori dari `useAccounts()`/`useCategories()` (cache perangkat saat offline); hanya dipakai untuk nama, filter, dan form.
- **Daftar:** per `occurredOn` (urutan dari `listTransactionsView`), header "Hari ini/Kemarin/Sen, 14 Des 2026" + "Keluar Rp …". Total keluar = pengeluaran **manual** hari itu, memakai aturan hitung yang sama dengan saldo/U (`deletedAt === null` dan (`onServer` atau `pending`)); pemasukan, transfer, penyesuaian, tombstone, dan `rejected` yang tak pernah sampai ke server tidak dihitung. "Hari ini" dari zona waktu sesi (`user.timezone`, `toLocalDate` engine).
- **Filter:** akun (cocok `accountId`/`toAccountId`) dan kategori, lewat `TransactionFilter` di klien (IndexedDB), state lokal halaman. Daftar dipotong per hari utuh, 100 baris per tahap.
- **Ubah:** ketuk baris → `TransactionSheet` → `editTransaction(id, input)`. `onSubmit` form tidak melempar: galat repositori jadi pesan di form, sheet tetap terbuka. Hapus: `ConfirmDialog` → `deleteTransaction(id)`. Transfer dan penyesuaian saldo (belum ditangani `TransactionForm`) tampil sebagai ringkasan baca-saja yang masih bisa dihapus.
- **Status per baris:** `SyncStateBadge` (`pending` "Belum tersinkron", `conflict` "Bentrok", `rejected` "Ditolak"; `synced` tanpa lencana).
- **Tindakan `conflict`/`rejected`** (panel di bawah baris):
  - `conflict` (edit kalah): "Diubah di perangkat lain; versi server dipakai." + **Terima versi server** (`discardOperation(clientId)`). Bila baris sudah dihapus di perangkat lain: "Dihapus di perangkat lain; perubahanmu tidak dipakai." + **Tutup**; baris tombstone tidak bisa dibuka.
  - `rejected`: pesan = `operation.lastError` (sudah dipetakan dari kode server oleh `pushTransactions`). **Perbaiki** membuka form berisi perubahan yang ditolak (`operation.data`) dan menyimpannya lewat `editTransaction` (operasi baru; catatan lama ditutup oleh repositori). Untuk `delete` yang ditolak: **Coba lagi** (`deleteTransaction`). **Buang** = `discardOperation`. Transfer/penyesuaian yang ditolak hanya bisa **Buang**.
- **Offline:** catatan "Kamu sedang offline…" (`useOnlineStatus`); membaca, mengubah, menghapus tetap jalan dari perangkat dan antre.
- **Masuk:** navigasi bawah "Riwayat" (K-12). Baris `recurring` (hasil worker) ditandai "Berulang" dan bisa diubah/dihapus seperti manual (§6).

### 7.12 Onboarding (`/onboarding`, `src/routes/(authenticated)/onboarding`, `src/lib/onboarding`, F02)

- **Alur** (`OnboardingFlow`): 4 langkah + ringkasan. Setiap langkah menyimpan saat "Lanjut"; "Lewati" ada di semua langkah (langkah 1 dilewati → ringkasan menyatakan B_h belum tersedia, F02-4).
  1. `PUT /budgets/current { income }` (`IncomeForm`, wajib ≥ Rp 1 bila "Lanjut").
  2. `PUT /budgets/current { fixedItems }` (`FixedItemsEditor`, saran = kategori `fixed`, D-23). Dilewati bila daftar sama dengan server (`fixedItemsSignature`, tidak peduli urutan karena server mengurutkan ulang). Error server berindeks dipetakan ke baris isian (`toFixedItemsErrors`).
  3. `POST /goals` target tabungan utama (`isPrimary: true`) lewat `GoalForm` (`lockType`), atau `PATCH` bila target tabungan aktif sudah ada (`diffGoal`). BR-5 ditolak di klien (`validateGoalForm`) dan server (`goalUnrealistic`).
  4. Akun saldo awal (`AccountRowsEditor`; saran "Tunai", "Rekening bank"): `POST /accounts` baris baru, `PATCH` baris lama yang berubah. Baris disimpan satu per satu; yang gagal dilaporkan per baris, yang berhasil memegang `source` sehingga mengulang tidak membuat akun ganda (`saveAccountRows`).
- **Ringkasan**: `buildOnboardingSummary` → `previewOnboarding` (F, S, B_h hari ini, `rejected`/`maxRealistic`). "Mulai" dan tombol Tutup (langkah 1) menulis kv `onboarding.dismissed = true` lalu `navigate('/', { replace: true })`.
- **Melanjutkan (A-29)**: titik awal = langkah pertama yang datanya kosong, diturunkan dari server (`deriveOnboardingProgress`: income terisi, ada `fixedItems`, ada target tabungan aktif, ada akun aktif); semua terisi → ringkasan. Penanda kv hanya menghentikan pembukaan otomatis; kartu lanjutkan tetap tampil sampai pemasukan terisi (D-33).
- **Online-saja (A-14)**: bila offline/data dari cache saat dibuka, tampil "Butuh koneksi internet" (tanpa menulis penanda). Setelah alur terbuka, putus jaringan tidak membuang isian; tombol simpan menampilkan galat jaringan.
- **`OnboardingContinueCard`** (`-components/continue-card.tsx`): kartu mandiri untuk Beranda; `null` bila belum dimuat atau pemasukan sudah terisi. Memakai `useOnboardingData()` (`useBudget` + `useGoals` + `useAccounts`).
- Rute `/onboarding` tanpa search param. Tanggal hari ini memakai zona waktu pengguna (`lib/onboarding/today.ts` → `toLocalDate` engine).
- **Beranda:** auto-buka dan kartu ajakan di Beranda dijelaskan di §7.5. Kartu Beranda memakai `NoIncomeCard` sendiri; `OnboardingContinueCard` di atas belum dipasang di Beranda dan menduplikasi teksnya, jadi pilih salah satu saat integrasi.

### 7.13 Layar Target (`/goals`, F03, `src/routes/(authenticated)/goals/`)

Rute `/goals` (terproteksi). Daftar dan mutasi memakai `useGoals`, `useSaveGoal`, `useArchiveGoal`,
`useDeleteGoal` (`src/lib/goals`); pratinjau form memakai `useBudget` untuk P dan T.

- **Daftar:** target aktif (utama di depan) dan toggle "Tampilkan diarsipkan". Kartu menampilkan
  progres % + bilah, `monthlyNeed`, `estimatedDate` ("Belum cukup data" bila `null`, A-19), tanda
  "Utama". Batas belanja: progres boleh > 100% (A-27), badge "Waspada" (>= 80%) / "Melewati batas"
  dan warna bilah dari `#/lib/goals/status` (§5.1), sama dengan kartu target utama Beranda.
- **Batas 3 aktif (F03-3):** tombol "Tambah target" nonaktif + catatan bila 3 aktif; "Buka arsip"
  nonaktif pada kondisi yang sama. 409 `goalLimitReached` dari server tetap dipetakan ke pesan form
  / peringatan halaman (daftar bisa usang di tab lain).
- **Form:** `GoalForm` (FE-6) di bottom sheet. Tambah: `validateGoalForm` (termasuk BR-5 klien:
  "Maksimal Rp ... per bulan"), POST. Ubah: tipe terkunci, hanya field yang berubah dikirim (PATCH).
  Tenggat yang sudah lewat setelah target dibuat (A-21) tidak memblokir perubahan lain: selama
  tenggat tidak diubah, "hari ini" untuk validasi diganti tanggal tenggat (`editContext`).
  Error server per `attr` lewat `mapGoalError`.
- **Aksi:** "Jadikan utama" (`PATCH {isPrimary: true}`, server menurunkan yang lama atomik),
  "Catat setoran" (`savedAmount` baru = terkumpul + setoran; S terkunci per periode sehingga batas
  harian periode ini tidak berubah, K-6), arsip dan hapus (dengan konfirmasi) dari sheet ubah,
  buka arsip dan hapus langsung di kartu arsip.
- **Offline / cache (A-14):** semua mutasi nonaktif saat `readOnly` (offline atau data dari cache);
  daftar tetap terbaca dari store `goals`.
- `today` pratinjau = hari ini di zona waktu pengguna (`toLocalDate` engine, `user.timezone`),
  `periodStartDay` dari `user`.

Masuk dari navigasi bawah "Target" (K-12). Kode error BE-8 baru (`deadlineNotAllowed`, `goalArchived`, `goalPrimaryConflict`) ditampilkan lewat `detail` server (§5.1).

### 7.14 Layar anggaran dan amplop (`/budget`, F02-5, F06-3, F06-5)

- **Rute** `src/routes/(authenticated)/budget/index.tsx` (+ `-components/`). Data dari `useBudget`, `useSaveBudget`, `useSetAllocation`, `useMoveAllocation`, `useEnvelopeUsage` (§5.1), `useCategories`, `useGoals`, `useTransactionsView`.
- **Isi layar** (atas ke bawah): periode (`1 Des – 31 Des 2026 · 31 hari`, lencana "Periode transisi"), `BudgetSummaryCard` (F, B_h, status D-02), "Periode ini" (pemasukan, tagihan tetap, tabungan S), "Amplop" (jatah per kategori fleksibel).
- **B_h** = `computeDailyLimitView` dengan U dari `flexibleSpending(rows, categories, { periodStart, today })` (cermin + overlay outbox, jadi transaksi yang belum tersinkron ikut). Kartu menampilkan skeleton sampai transaksi dan kategori terbaca. Kategori gagal dimuat: B_h `–`, F tetap tampil. `today` dari `toLocalDate` memakai zona waktu sesi.
- **F untuk tampilan** = `remainingPeriod` dari `computeDailyLimitView` tanpa pengeluaran (sama dengan `flexibleFund` server pada periode berjalan; pada proyeksi, F dihitung ulang). Tidak ada rumus F/S ganda di layar. S proyeksi = `savingsNeed` target tabungan utama hari ini (D-31), 0 untuk batas belanja.
- **Periode:** `resolveBudgetPeriod` (periode server, atau proyeksi `periodAfter`/`periodFor` saat offline lewat akhir periode, §3.5). "Periode transisi" bila `periodFor(awal periode)` berbeda dari periode yang ditampilkan (tanggal mulai periode diganti, D-32).
- **Proyeksi offline:** bagian "Periode berikutnya" + catatan "belum dibuat di server". Jatah yang tampil = jatah default kategori fleksibel aktif (`monthlyLimit`, sama seperti salinan server D-11), baca-saja, tanpa pindah jatah.
- **Edit "Periode ini"** lewat sheet: `IncomeForm` (hanya `income` dikirim; kosong ditolak, Rp 0 boleh; tanpa perubahan tidak memanggil API) dan `FixedItemsEditor` (seluruh daftar dikirim, `validateFixedItems`; error server `fixedItems[i].field` dipetakan ke baris lewat indeks kiriman). Tanpa anggaran sama sekali: ajakan "Isi pemasukan" yang membuat periode lewat `PUT /budgets/current`.
- **Amplop:**
  - Baris = kategori fleksibel aktif + kategori lain yang masih memegang jatah (diarsipkan / berganti jadi tetap, A-17). Yang berganti jadi tetap hanya bisa dilepas jatahnya.
  - Ringkasan "Dana fleksibel / Sudah dijatah / Belum dijatah atau Kelebihan".
  - Peringatan `overAllocated` (Σ jatah > max(F, 0)) berupa catatan, tidak memblokir pencatatan.
  - Atur jatah: validasi klien meniru server (`allocationCeiling`): kenaikan jatah tidak boleh membuat Σ > max(F, 0) (pesan `allocationExceedsFund` + "Maksimal Rp …"); menurunkan atau mempertahankan jatah selalu boleh walau `overAllocated`. Kosong/0 ditolak; "Hapus jatah" mengirim `amount: null`. Galat server per `attr` (`amount`, `categoryId`, `fromCategoryId`, `toCategoryId`) lewat `mapEnvelopeError`.
  - "Pindahkan jatah": dari (jatah > 0), ke (fleksibel aktif selain asal), jumlah ≤ jatah asal. Σ tidak berubah.
  - Pemasukan belum diisi: jatah tidak bisa diatur (`incomeRequired`).
  - **Terpakai dan jatah habis (F06-4):** tiap amplop ber-jatah menampilkan "Terpakai Rp X · Sisa Rp Y" (atau "Lebih Rp Y") dari `useEnvelopeUsage` (§5.1), bar progres (`aria-hidden`; angkanya sudah teks), dan `StatusBadge` "Jatah habis" (`warn` tepat habis, `bad` bila lebih). Di atas daftar: "Jatah <nama> sudah habis. Kamu tetap bisa mencatat pengeluaran." Hanya peringatan; pencatatan dan alur jatah tidak diblokir.
- **Offline (A-14):** `useBudget().readOnly` (offline atau data dari cache kv): semua baris tidak bisa diketuk, tombol "Pindahkan jatah" nonaktif, catatan "Mode baca-saja". Kembali online: data server menggantikan cache otomatis.
- **Teks kategori (D-11):** hint jatah di form kategori dan subjudul baris kategori kini "Jatah default untuk periode berikutnya" (jatah periode ini diatur di Anggaran).
- **Tes:** `test/routes/budget/` (`envelopes`, `budget-view`, `budget-page`). Tes halaman memetakan `toLocalDate` ke 2026-11-10 lewat `jest.mock`.

### 7.15 Layar Transaksi berulang (`/recurring`, F08, `src/routes/(authenticated)/recurring/`)

| File (`-components/`)      | Isi                                                                                                                                                            |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `recurring-page.tsx`       | Kontainer: daftar aktif/dijeda, notice offline/batas, aksi jeda/lanjutkan/hapus (`ConfirmDialog`), galat aksi di atas daftar.                                  |
| `recurring-card.tsx`       | Satu aturan: nama, jenis · akun · kategori, nominal, jadwal, "Berikutnya", badge Dijeda, peringatan `lastError`, tombol aksi ber-`aria-label` "<Aksi> <nama>". |
| `recurring-form-sheet.tsx` | Kontainer form: akun/kategori, validasi, POST atau PATCH parsial, pemetaan error server.                                                                       |
| `recurring-form.tsx`       | Isian form (presentasional).                                                                                                                                   |
| `recurring-values.ts`      | Murni: deskripsi jadwal, tanggal ramah, nilai awal, validasi, `diffRecurring`, `placeErrors`, `groupRules`, `RECURRING_RULE_LIMIT`.                            |

- **Masuk:** dari Profil (`ManageLinks`) dan tautan "Kelola" kartu pengingat Beranda; tidak ada slot navigasi bawah (K-12).
- **Data:** `useRecurringRules()` tanpa parameter (daftar lengkap, mengisi cache kv); aktif/dijeda dipisah di klien (`groupRules`: aktif urut `nextRunOn` lalu nama, dijeda mengikuti urutan server). Nama akun/kategori dari `useAccounts`/`useCategories`. "Hari ini" = `useToday(resolveTimeZone(user.timezone))`.
- **Baca-saja (A-S3-4):** `readOnly` menonaktifkan Tambah, Jeda/Lanjutkan, Ubah, Hapus, dan menampilkan banner. **Batas 50** (A-S3-5) dihitung dari aktif + dijeda: Tambah nonaktif + notice (`aria-describedby`); 409 `recurringLimitReached` tetap tampil di atas form.
- **Tampilan:** jadwal "Setiap hari", "Setiap <Senin..Minggu>" (`dayOfWeek` ISO), "Setiap bulan tanggal N", N ≥ 29 ditambah "(bulan pendek: hari terakhir)" (F08-5). Tanggal berikutnya = `nextRunOn` server ("Hari ini", "Besok", "Jumat, 25 Des", tahun lain dengan tahun); FE tidak menghitung jadwal. `lastError` → "Transaksi terakhir gagal dibuat." + pesan katalog (`lib/errors/map.ts`; kode tak dikenal "Penyebabnya belum dikenali."), tidak pernah kode mentah.
- **Form:** Jenis (segmen; terkunci saat mengubah), Nama (≤ 50), Nominal (`NominalField`), Akun (`AccountPicker`: aktif + akun terpilih bila diarsipkan, A-16), Kategori (`CategoryChips`, hanya Pengeluaran, wajib), Frekuensi, Hari (chip Senin–Minggu) atau Tanggal (1–31 dengan petunjuk bulan pendek), Tanggal mulai (`min` hari ini), Catatan (≤ 200, kosong → `null`).
  - Aturan baru: Pengeluaran, akun bawaan (`resolveDefaultAccountId`), Bulanan tanggal hari ini, mulai hari ini. POST selalu lengkap sesuai `RecurringRuleInput`; field jadwal yang tidak dipakai `null`, `categoryId: null` untuk Pemasukan.
  - Mengubah (F08-4): catatan "Perubahan hanya berlaku untuk kemunculan berikutnya."; PATCH hanya field yang berubah, `type` tidak pernah dikirim. Tanggal mulai hanya tampil bila frekuensi/hari diubah, nilainya `max(startOn lama, hari ini)`. Tanpa perubahan → sheet tertutup tanpa request.
  - Kirim ganda dicegah `submittingRef`/`actingRef` (pola S1). Error server per `attr` (`mapRecurringError`); error untuk field yang sedang tidak tampil dipindah ke pesan form (`placeErrors`, `role="alert"`).
- **Tes:** `test/routes/recurring/` (`recurring-page`, `recurring-values`), `test/lib/recurring/`.

### 7.16 Layar Laporan (`/reports`, F10, `src/routes/(authenticated)/reports/`)

| File                              | Isi                                                                  |
| --------------------------------- | -------------------------------------------------------------------- |
| `index.tsx`                       | Rute + `validateSearch` (`?periode=` hanya `LocalDate` valid).       |
| `-components/reports-page.tsx`    | Layar dan keadaan (memuat, kosong, offline, gagal), pemilih periode. |
| `-components/report-sections.tsx` | Ringkasan, Tabungan, Belanja per kategori, Status harian.            |
| `-components/report-download.tsx` | Unduh CSV periode terpilih.                                          |
| `-components/report-values.ts`    | Murni: label periode, persen bagian.                                 |

- **Masuk:** tautan Laporan di Beranda dan di Profil (`ManageLinks`); tanpa slot navigasi bawah.
- **Periode di URL** (`?periode=<periodStart>`). Nilai yang tidak ada di `GET /reports/periods` → periode terbaru, lalu URL dirapikan (`replace`, `search: {}`). Ganti periode juga `replace`: periode adalah filter layar, jadi tombol kembali keluar dari Laporan; muat ulang mempertahankan periode.
- **Data:** daftar periode dulu, lalu `GET /reports/monthly` dengan `periodStart` eksplisit (kueri ditahan `enabled` sampai daftar ada). FE hanya menghitung `sisa = flexibleFund − flexibleSpent` dan persen tampilan. Batang kategori = bagian dari total belanja periode (tetap dan fleksibel); jatah dan "Lewat jatah Rp X" ditulis sebagai teks. Label periode: bulan kalender penuh → "Desember 2026", selain itu "25 Nov – 24 Des 2026"; periode berjalan diberi "Berjalan" di pemilih dan lencana di Ringkasan.
- **Belum ada pemasukan** (daftar kosong, atau `budgetNotFound`/`incomeRequired`) → ajakan "Isi pemasukan" ke `/onboarding`, bukan layar error.
- **Offline:** tanpa data → "Laporan butuh koneksi internet" tanpa angka; data periode itu sudah dimuat di sesi ini → angka tetap tampil dengan keterangan "belum diperbarui". Unduh CSV nonaktif offline (`aria-describedby` alasan).
- **Gagal:** tanpa data → "Laporan belum bisa dimuat" + Coba lagi; ambil ulang gagal saat data sudah ada → angka lama dengan peringatan + Coba lagi.
- **Belum tersinkron:** `useSyncStatus().pending` > 0 → pemberitahuan jumlahnya dan bahwa catatan itu belum dihitung di laporan maupun CSV.
- **Unduh CSV:** `from = periodStart`, `to = periodEnd` periode terpilih (§5.4); komponen dipasang ulang per periode (`key`) agar status unduhan lama tidak terbawa. "Mengunduh…" (tombol nonaktif), sukses (`role="status"`, nama berkas), gagal (`role="alert"`). `exportTooLarge` memakai kalimat sendiri karena rentang tidak bisa diubah di layar ini; kode lain lewat `mapExportError`.
- **Tes:** `test/routes/reports/` (`reports-page` dengan router penuh dan server tiruan lewat adapter axios, `report-values`).

### 7.17 Layar Notifikasi (`/profile/notifications`, F10-2..4, `src/routes/(authenticated)/profile/notifications.tsx`)

- **Masuk:** Profil → Notifikasi (`ManageLinks`). Navigasi bawah tetap menandai Profil.
- **"Di perangkat ini"** (`notification-device-section.tsx`): status berlabel teks (Aktif, Belum aktif, Diblokir, Perlu dipasang, Tidak didukung, Belum siap) dengan penjelasan masing-masing (§4.12); tombol Aktifkan / Kirim notifikasi uji / Matikan. Server tanpa VAPID (`vapidPublicKey: null`) → "Notifikasi belum tersedia". Hasil uji lewat `describeTestResult`.
- **"Jenis notifikasi"** (`notification-settings-section.tsx`, `notification-switch.tsx`): 4 saklar (`<input type="checkbox" role="switch">`, teks Nyala/Mati) dan jam ringkasan 00.00–23.00 (nonaktif bila ringkasan malam mati). Simpan bergiliran: satu PUT berjalan, perubahan berikutnya dikirim sebagai objek lengkap terbaru setelahnya; gagal → semua perubahan yang belum tersimpan kembali ke nilai server dan pesan tampil.
- **Offline:** pemberitahuan, saklar dan tombol nonaktif.
- **Tes:** `test/routes/profile/notifications.test.tsx`, `session-push.test.tsx`.

## 8. Verifikasi manual terhadap API nyata

Dilakukan sebelum merge Sprint 1 (S1-FE-13). Jangan memakai server dev yang sedang dipakai pengembang lain.

- **Instance API kedua dengan DB sendiri:** di repo BE, `DATABASE_NAME=<db> pnpm migration:run`, lalu `PORT=3201 CORS_ORIGINS=http://localhost:3113 DATABASE_NAME=<db> node dist/main` (jalankan `pnpm build` bila `dist` tertinggal). FE: `API_URL=http://localhost:3201/api/v1 pnpm exec vite dev --port 3113`. Origin FE harus sama persis dengan `CORS_ORIGINS` (cookie refresh memakai credentials). Hati-hati mematikan proses: jangan `pkill -f dist/main`, itu juga mengenai `nest start --watch` milik orang lain; matikan lewat PID.
- **Alur yang dijalankan:** daftar (dengan username) → tambah akun → kategori bawaan 11 (6 fleksibel, 5 tetap) → keluar → masuk dengan **username** (akun dan kategori kembali dari server) → hapus akun (sandi salah ditolak, sandi benar → `/sign-in?deleted=1`) → IndexedDB `batas-harian` kosong di semua store (`accounts`, `categories`, `kv`, `outbox`) dan tidak ada cookie yang terbaca JS.
- **Pemeriksaan PWA** (`pnpm build && pnpm preview`): manifest tersaji di `/manifest.webmanifest`, `sw.js` terdaftar dan mengontrol halaman, app shell di-precache, tidak ada `runtimeCaching` untuk `/api` (§4.1).

## 9. Tes end-to-end (Playwright)

Menguji FE hasil build (service worker hanya ada di sana) terhadap API nyata dengan DB sendiri. Server dev :3000/:3001 dan DB `keuangan` tidak disentuh.

### 9.1 Menjalankan

- Sekali per mesin: `pnpm exec playwright install chromium`.
- Prasyarat: Node ≥ 22.18 (`e2e/server/start.ts` dijalankan `node` langsung dengan type stripping), Postgres BE hidup (`docker compose up -d postgres` di repo BE), repo BE dengan `node_modules` dan `.env` di `../be-keuangan` (timpa lewat `E2E_BE_DIR`), port 3100 dan 3101 bebas. Prasyarat yang hilang menggagalkan run dengan pesan yang menyebut penyebab dan cara memperbaikinya.
- `pnpm test:e2e` menyiapkan semuanya dari nol, menjalankan tes, lalu mematikan semua proses (port 3100/3101 kembali bebas). Bisa diulang tanpa pembersihan manual. Satu berkas: `pnpm test:e2e e2e/smoke.spec.ts`; mode UI: `pnpm test:e2e --ui`.
- Hasil: `playwright-report/` (`pnpm exec playwright show-report`). Trace dan screenshot hanya untuk tes gagal, di `test-results/` (`pnpm exec playwright show-trace <trace.zip>`). Keduanya di `.gitignore` dan `ignores` ESLint.
- Log server: `$TMPDIR/batas-harian-e2e/{web-build,api-build,migrate,api,web}.log`.

### 9.2 Yang dilakukan `webServer` (`e2e/server/start.ts`)

1. Cek prasyarat (repo BE, port, Postgres).
2. Paralel, ke `$TMPDIR/batas-harian-e2e/` (dihapus setiap run):
   - FE: `vite build --outDir web` dengan `API_URL=http://localhost:3101/api/v1`; GlitchTip dimatikan (`GLITCHTIP_DSN`, `PRIVATE_GLITCHTIP_AUTH_TOKEN` kosong).
   - API: `tsc -p tsconfig.build.json --outDir api/dist` dari repo BE (`dist/` repo BE milik server dev, tidak disentuh). `api/` berisi symlink `node_modules` dan `.env` milik BE, serta `src` → `dist` dengan `NODE_PATH=api/`, karena kode BE mengimpor `src/...` yang hanya ditulis ulang oleh `nest build`.
3. `DROP DATABASE … WITH (FORCE)` lalu `CREATE DATABASE` untuk `keuangan_test_e2e` (timpa lewat `E2E_DATABASE_NAME`; nama yang tidak berawalan `keuangan_test_` ditolak), lalu `typeorm migration:run`.
4. API `node dist/main.js` dengan **cwd = `api/`**: path entitas dan migrasi di `src/database/database.ts` relatif ke cwd (`dist/**/*.entity.js`), cwd lain membuat setiap endpoint 500. Env di atas `.env` BE: `PORT=3101`, `DATABASE_NAME`, `CORS_ORIGINS=http://localhost:3100`, `AUTH_COOKIE_SECURE=true`, `THROTTLE_AUTH_LIMIT=100000` (semua permintaan dari satu IP), `SCHEDULER_ENABLED=false` (cron tidak mengubah data di tengah tes), `DSN_SENTRY` kosong.
5. `vite preview --outDir web --port 3100 --strictPort`. Playwright menunggu port 3100, lalu setelah tes membunuh seluruh grup proses.

### 9.3 Konfigurasi (`playwright.config.ts`)

Satu proyek `ponsel`: Chromium dengan profil Pixel 7 (UA Android, `isMobile`, sentuh) dan viewport 375×812, `locale: 'id-ID'`, `timezoneId: 'Asia/Jakarta'`, `baseURL` `http://localhost:3100`. Trace `retain-on-failure`, screenshot `only-on-failure`, tanpa retry.

### 9.4 Pembantu (`e2e/support/`)

| Modul            | Isi                                                                                                                                                                                                                                                                                                            |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `api.ts`         | `registerUser(request, overrides?)` → `TestUser` (profil + `password` + `accessToken`, email `qa-<id>@example.test`); `createAccount`, `updateBudget`, `listCategories`, `pushTransactions` (lewat `POST /sync/transactions`, gagal bila ada operasi bukan `created`); `authHeaders`, `localDate`, `uniqueId`. |
| `db.ts`          | `sql<TRow>(text, values?)` di DB uji (driver `pg` dipinjam dari repo BE); `withDatabase(fn)` untuk beberapa kueri dalam satu koneksi.                                                                                                                                                                          |
| `ui.ts`          | `signInViaUi(page, user)`: masuk lewat `/sign-in` dengan email dan menunggu layar berpindah.                                                                                                                                                                                                                   |
| `env.ts`         | `WEB_URL`, `API_URL`, `DATABASE_NAME`, `BE_DIR`, kredensial DB (env shell, lalu `.env` BE).                                                                                                                                                                                                                    |
| `clock.ts`       | `QA_TIME_ZONE` (zona ber-offset tetap yang jam lokalnya sekarang 13.xx, jauh dari tengah malam dan jendela worker) dan `qaDate`/`qaIso`/`qaInstant` untuk tanggal dan instan di zona itu.                                                                                                                      |
| `push.ts`        | `PushDevice` (PushManager dan izin palsu di atas service worker asli: `install`, `activate`, `receive` lewat CDP, `notifications`, `tapNotification`), `routePushApi`, `registeredEndpoints`, `openNotifications`.                                                                                             |
| `scenario.ts`    | Skenario flow dengan periode tetap (hari ke-11 dari 30): `registerFlowUser`, `setBudget`, `setTrackingStart`, `callApi`/`apiData`, `expense`.                                                                                                                                                                  |
| `test.ts`        | `test` turunan Playwright dengan fixture `worker` (satu `FlowWorker` per pekerja) dan kunci advisory Postgres agar tes flow tidak saling menjalankan worker.                                                                                                                                                   |
| `worker.ts`      | `FlowWorker`: worker dan API BE asli hasil kompilasi di atas DB uji dengan `now` dari tes (`run`), server push palsu (`deliveries`, `markGone`), `start`/`stop`.                                                                                                                                               |
| `worker-host.ts` | Proses anak `FlowWorker`: merakit `AppModule` asli, menjalankan `SchedulerRunner.run(now)`, hanya `PushSender.send` yang diganti pencatat.                                                                                                                                                                     |

Tipe body/respons diimpor dari `#/types/api/*` dan `#/lib/*` (`import type`), jadi pembantu ikut kontrak yang sama dengan aplikasi.

### 9.5 Menulis tes

- Berkas `e2e/**/*.spec.ts`. Impor relatif memakai ekstensi `.ts` (wajib untuk modul yang ikut dimuat `start.ts`; dipakai di semua berkas `e2e/` agar seragam).
- Setiap tes mendaftarkan akunnya sendiri; DB tidak dikosongkan antar tes. Pengguna tanpa anggaran dialihkan ke onboarding saat membuka Beranda: panggil `updateBudget` dulu bila tes tidak menguji onboarding.
- Respons yang sulit dipicu (429, 5xx, jaringan putus) disimulasikan dengan `page.route` / `context.setOffline`, bukan dengan membanjiri API.
- Jest hanya memungut `test/**/*.test.{ts,tsx}`, jadi `e2e/` tidak ikut. `tsc --noEmit`, ESLint, dan Prettier memeriksa `e2e/` dan `playwright.config.ts`.
