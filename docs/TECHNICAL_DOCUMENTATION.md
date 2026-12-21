# Dokumentasi Teknis — fe-keuangan

Dokumen hidup. Perbarui untuk perubahan arsitektural: service worker/offline, sinkronisasi, auth flow, Web Push, pola lintas fitur.

## 1. Stack

React 19, Vite 8, TanStack Router (file-based) + Query, Zustand, Tailwind 4, Jest 30 + Testing Library, Sentry/GlitchTip. Asal: `frontend-boilerplate-tsr`.

PWA dan offline: `vite-plugin-pwa` + `workbox-window` (service worker), `idb` (IndexedDB), dan `fake-indexeddb` (dev, tes). Daftar dependensi Sprint 1 dibekukan setelah wave G1. Dependensi baru dieskalasi ke tech lead.

## 2. Konfigurasi

Lihat `.env.example`. Dev: `API_URL=http://localhost:3001/api/v1`. FE dan API wajib same-site agar cookie refresh HttpOnly terkirim (DECISIONS D-18), origin FE wajib ada di `CORS_ORIGINS` API, dan `connect-src` di `CSP_HEADER` wajib memuat origin API. Tidak ada env nama cookie auth: FE tidak membaca atau menulis cookie apa pun.

## 3. Autentikasi

Sesi mengikuti D-18 (token di memori + cookie refresh HttpOnly). Masuk memakai email **atau** username (D-25). Tanpa Google Sign-In dan passkey (D-25). Kunci PIN (D-19) didokumentasikan bersama gerbang kunci.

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
  - Throttle 429 `tooManyRequests` hanya berlaku untuk register/login.
- `establishSession(session, { interactive })` mengikat data lokal ke pemilik sesi (`ensureOwner`, cache `session.user`), memasang `AuthSessionDto` ke store, dan menyiarkannya ke tab lain (§3.4). `interactive: true` hanya dipakai `registerAction`/`loginAction` (sandi baru diketik): hitungan salah PIN dikembalikan ke 0 (`resetFailures()`) dan gerbang kunci dibuka (§3.9). Refresh senyap lewat cookie **tidak** melakukan keduanya.
- `refreshSession()` → `POST /auth/refresh` tanpa body. Mengembalikan `'authenticated' | 'anonymous' | 'offline'`:
  - 200 → sesi dipasang.
  - 401 (`refreshTokenInvalid`, `refreshTokenReused`) atau 403 (`originNotAllowed`) → sesi dikosongkan, `anonymous`.
  - Tanpa respons atau 5xx → `markOffline()` (token dibuang, `user` dipertahankan), `offline`.
- `signOutAction({ keepLocalData? })` menunggu refresh yang sedang berjalan (agar sesi tidak terpasang lagi), memanggil `POST /auth/logout` di bawah lock yang sama, lalu **selalu** mengosongkan sesi lokal (cache query ikut kosong) walau request gagal, dan menyiarkan `signed-out` ke tab lain. Default: data lokal ikut dihapus (`wipeLocalData` → `clearAllUserData`, semua store termasuk kv: PIN, pemilik, cache profil, A-10). Kegagalan penghapusan lokal ditelan, karena `ensureOwner` pada masuk berikutnya tetap membersihkan data pengguna lain. `keepLocalData: true` mempertahankan IndexedDB (data, pemilik, cache profil, PIN); hanya dipakai layar kunci setelah PIN salah 5× (K-6).
  - Antrean belum tersinkron ikut hilang; Profil memperingatkan jumlahnya (`countPending`) sebelum keluar.
  - Keluar dari UI **butuh internet** (tombol nonaktif saat offline) agar cookie refresh benar-benar dicabut. Bila request logout gagal (server tak terjangkau), cookie baru kedaluwarsa sendiri dan membuka aplikasi online berikutnya memulihkan sesi.
- `deleteAccountAction(password)` → `DELETE /me` (D-20):
  - Memakai `authHttp` + header `Authorization` manual, bukan `api`: (1) browser hanya menerapkan `Set-Cookie` penghapus cookie refresh pada request `withCredentials`, (2) interceptor `api` menganggap setiap 401 sebagai token kedaluwarsa, padahal `reauthFailed` (sandi salah) juga 401, sehingga sandi salah terkirim dua kali dan melipatgandakan hitungan throttle.
  - Sebelum mengirim, sesi dipastikan segar (`expiresAt` > 30 detik, kalau tidak `refreshSession`). 401 selain `reauthFailed` → refresh satu kali lalu ulangi satu kali.
  - Sukses (204): store `anonymous`, broadcast `signed-out`, `wipeLocalData()`. Gagal: `ActionResult` dengan `message` dan `error` (`reauthFailed` → field sandi, lainnya → pesan umum). Offline atau sesi berakhir saat refresh → `ok: false` tanpa menghapus apa pun.
- `updateSessionUser(user)`: hasil `GET/PATCH /me` ke store, cache offline, dan tab lain (pesan `{type:'user'}`; tidak menaikkan versi sesi sehingga tidak mengganggu dedup refresh). Diabaikan bila bukan pengguna sesi atau tidak berubah.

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
  - Hasil `anonymous` → `redirect('/sign-in', { redirect: location.href })`. Hasil `offline` → buka offline bila profil cache dan PIN ada (§3.9), selain itu `redirect('/sign-in', { offline: 1 })`.
  - Setelah sesi ada (online atau buka offline), `syncPinStatus()` membaca PIN dari IndexedDB di **setiap** navigasi. Belum ada PIN → hanya `/security` dan `/profile` (memuat tombol Keluar) yang terbuka, tujuan lain dialihkan ke `/security` (K-5). Komponen rute: `LockGate` membungkus `AppShell` (§3.9).
- `(auth)/route.tsx` `beforeLoad`: status `unknown` → refresh dulu. Jika `authenticated`, diarahkan ke `/`, jadi pengguna dengan cookie refresh valid tidak perlu masuk lagi.
- `/sign-in` `validateSearch`: `redirect` hanya diterima bila path internal (`/…`, bukan `//…` atau `/\…`) untuk mencegah open redirect. `offline=1` menampilkan `NETWORK_ERROR_MESSAGE`; `pinLocked=1` menampilkan pesan PIN salah 5× (§3.9). Form masuk memakai satu field "Email atau username" (`identifier`); layarnya dijelaskan di §7.4.

### 3.7 Batasan yang diketahui

- Setelah keluar, tab lain tanpa `BroadcastChannel` masih memegang access token di memori sampai kedaluwarsa (≤ 15 menit) atau sampai 401 berikutnya. Access token JWT tidak dicabut di server.
- `/sign-in` setelah `navigation.toSignIn` dimuat ulang, jadi status kembali `unknown` dan guard `(auth)` memanggil refresh sekali lagi (ditolak lagi, lalu form tampil).

### 3.8 Kunci perangkat: PIN (D-19, `src/lib/lock/pin.ts`)

PIN 6 digit mengunci aplikasi di satu perangkat. Seluruhnya lokal: tidak ada endpoint, tidak dikirim ke server, dan berfungsi offline. Gerbang kunci (idle 60 detik, background, layar kunci) ada di §3.9 dan memakai modul ini; bagian ini hanya penyimpanan, verifikasi, `PinPad`, dan halaman pengaturan.

- **Penyimpanan:** `kv['lock.pin'] = { hash, salt, iterations, failedAttempts }` (IndexedDB, §4.6).
  - `hash`: PBKDF2-SHA256 lewat WebCrypto (`crypto.subtle.deriveBits`), **210.000 iterasi**, keluaran 256-bit. `salt`: 16 byte acak (`crypto.getRandomValues`), baru setiap `setPin`. Keduanya base64. PIN tidak pernah disimpan atau dicatat.
  - `iterations` disimpan per rekaman dan dibaca ulang saat verifikasi, jadi kenaikan iterasi di masa depan tidak merusak PIN yang sudah ada.
  - Rekaman yang bentuknya salah (hilang field, tipe keliru) dianggap **belum ada PIN**.
- **Fungsi:**
  - `setPin(pin)` menolak selain 6 digit ASCII (`isValidPin`), lalu menimpa rekaman dengan `failedAttempts: 0` dan memberi tahu gerbang kunci bahwa PIN sudah ada (`lockStore.setPinConfigured(true)`).
  - `verifyPin(pin)` → `{ ok: true }` atau `{ ok: false, reason }` dengan `reason`:
    - `wrong` (membawa `failedAttempts` dan `remainingAttempts`),
    - `locked` (sudah `MAX_PIN_ATTEMPTS` = 5 salah, PIN benar pun ditolak tanpa derivasi),
    - `missing` (belum ada PIN).
  - `resetFailures()` mengembalikan hitungan ke 0. **Pemanggil wajib memakainya setelah masuk ulang online** sebagai tindak lanjut `locked`, kalau tidak PIN tetap terkunci. Verifikasi benar juga mereset hitungan, jadi yang dihitung adalah salah berturut-turut.
  - `getPinStatus()` → `{ configured, failedAttempts, locked }`. `isPinSupported()` false di konteks tidak aman (tanpa HTTPS, `crypto.subtle` tidak ada).
- **Perbandingan waktu-konstan:** hash dibandingkan dengan XOR seluruh byte lalu diperiksa sekali di akhir, bukan `===` pada string atau berhenti di byte pertama yang beda.
- **Penghitung salah:** `failedAttempts` diubah lewat satu transaksi IndexedDB `readwrite` pada `kv` (baca, naikkan, tulis). Transaksi tulis pada store yang sama berjalan satu per satu, jadi percobaan serentak (satu tab atau lintas tab) tidak kehilangan hitungan dan tidak bergantung pada Web Locks.
  - `verifyPin` menaikkan dan menyimpan hitungan **sebelum** derivasi, sehingga menutup tab di tengah pemeriksaan tidak menghindari hitungan. Percobaan serentak yang melewati batas 5 langsung `locked` tanpa derivasi.
  - Verifikasi benar mereset hitungan hanya bila hash dan salt yang tersimpan masih yang diperiksa (PIN tidak diganti selama derivasi).
  - Web Lock `batas-harian:pin`, bila tersedia, hanya menyerialkan derivasi PBKDF2 yang mahal; bukan penjamin hitungan.
- **Batas ancaman:** hash dan salt ada di IndexedDB yang bisa dibaca penyerang dengan akses ke profil peramban. 210.000 iterasi hanya memperlambat tebakan offline (ruang PIN 6 digit = 10⁶). Batas 5× hanya ditegakkan oleh kode FE dan hitungan di IndexedDB yang sama: penyerang yang bisa menulis IndexedDB (atau menjalankan JS di origin) bisa mereset hitungan atau menebak langsung terhadap hash tanpa batas. Atomisitas hanya melindungi dari percobaan serentak lewat UI/kode aplikasi. PIN adalah penghalang untuk orang yang memegang perangkat yang sedang terbuka, bukan enkripsi data (D-21 masih usulan).
- **`PinPad`** (`src/components/lock`, `import { PinPad } from '#/components/lock'`), dipakai ulang oleh layar kunci:
  - Props: `label` (judul langkah, juga nama grup aksesibel), `onComplete(pin)`, `error?`, `disabled?`.
  - Pad mengelola digitnya sendiri; `onComplete` dipanggil sekali di digit ke-6. Selama `disabled` titik tetap penuh. Begitu `disabled` kembali `false` **atau** `error` terisi, pad mengosongkan diri untuk percobaan berikutnya. Pemanggil mengosongkan `error` saat mulai memeriksa dan mengisinya bila gagal. `error` tampil hanya saat pad kosong dan hilang begitu digit baru diketik. Mengunci selamanya = `disabled` + `error`.
  - Keyboard fisik: `0-9` (termasuk numpad) dan Backspace didengar di `document`, kecuali ada Ctrl/Meta/Alt atau fokus di kolom isian. Hanya satu `PinPad` boleh terpasang pada satu waktu; gerbang kunci menjamin ini dengan tidak merender isi aplikasi sama sekali saat layar kunci tampil (§3.9).
  - Grid 3×4 tombol datar (`h-16`, di atas target sentuh 44 px), indikator 6 titik (`role="img"`, "n dari 6 digit terisi"), error `role="alert"`, `aria-busy` saat `disabled`.
- **Halaman Keamanan** (`/security`, `src/routes/(authenticated)/security`):
  - Belum ada PIN: langsung alur buat PIN dua langkah (PIN, ulangi). Tidak sama → kembali ke langkah 1 tanpa menyimpan.
  - Sudah ada PIN: baris "Ubah PIN" membuka alur tiga langkah (PIN lama, PIN baru, ulangi). PIN lama diperiksa lewat `verifyPin`, jadi salah di sini ikut dihitung ke batas 5×. Mencapai batas mengunci pad dan menonaktifkan "Ubah PIN" dengan pesan; tidak ada keluar otomatis di halaman ini, itu tugas layar kunci (§3.9).
  - Tanpa WebCrypto (`isPinSupported()` false) halaman hanya menampilkan pesan agar membuka lewat HTTPS.
  - Halaman ini dibuka dari Profil (tautan `<Link to="/security">`), bukan dari navigasi bawah.
- **Tes:** `crypto.subtle` dan `TextEncoder` tidak ada di jsdom; setiap file tes yang memakai PIN memasang `webcrypto` dan `TextEncoder` dari Node ke `globalThis` di dalam file itu sendiri. Hash diuji terhadap `pbkdf2Sync` Node sebagai implementasi pembanding independen.

### 3.9 Gerbang kunci aplikasi (D-19, D-18, S1-FE-12)

Gerbang hanya pembatas **UI**. Sesi di memori (access token) tetap hidup saat terkunci, dan tidak ada yang dienkripsi (D-21 masih usulan). Seluruhnya lokal dan berfungsi offline.

- **Store** (`src/lib/lock/store.ts`, zustand tanpa persist): `{ locked, pinConfigured }`. `locked` awalnya `true`, jadi setiap dokumen baru (cold start, reload) terkunci. `pinConfigured` `null` = belum dibaca. Layar kunci menutup bila `locked && pinConfigured !== false`.
  - Menjadi `locked: false` hanya karena: PIN benar di layar kunci, masuk/daftar dengan sandi (`establishSession({ interactive })`), atau perangkat belum punya PIN (tidak ada yang dikunci, `syncPinStatus`).
  - Hanya `lockIfPinSet()` yang mengunci. Navigasi biasa tidak pernah mengunci ulang.
- **`LockGate`** (`src/components/lock/lock-gate.tsx`) membungkus `AppShell` di `(authenticated)/route.tsx`. Saat tertutup ia **hanya** merender `LockScreen`; isi aplikasi dilepas dari DOM (data sensitif tidak terlihat atau terbaca, dialog/sheet ikut tertutup, dan hanya satu `PinPad` yang mendengarkan keyboard). Guard rute menunggu pembacaan PIN sebelum komponen dirender, jadi cold start tidak pernah memperlihatkan isi sebelum kunci.
- **Pemicu kunci** (`src/lib/lock/triggers.ts`; aktif hanya bila PIN ada):
  - `useIdleLock(IDLE_LOCK_MS = 60_000)`: tidak ada `pointerdown`/`pointermove`/`keydown`/`scroll` (capture, termasuk elemen yang bisa di-scroll)/`touchstart`/`wheel` selama 60 detik. Pendengar hanya mencatat waktu terakhir; satu pewaktu memeriksa selisihnya. Tidak berjalan saat sudah terkunci.
  - `useBackgroundLock()`: `visibilitychange` ke `hidden` mengunci seketika (cuplikan app switcher tidak memperlihatkan isi). `visible` mengunci lagi (idempoten) untuk halaman yang dibekukan sebelum pendengar `hidden` berjalan. Ambang: 0 detik (D-19: kembali dari background = kunci).
  - `lockIfPinSet()` mengunci sinkron bila PIN sudah diketahui ada; kalau belum, membaca PIN dulu. PIN tidak terbaca → gagal tertutup (terkunci).
- **Layar kunci** (`LockScreen`): `fixed inset-0`, latar `bg-brand` opak dengan kolom krem (seperti `AppShell`), judul kecil, `PinPad`, pesan `PIN salah. Sisa N percobaan.`, tombol "Keluar" sekunder (`outline`).
  - PIN benar → `lockStore.unlock()`; `verifyPin` mereset hitungan salah.
  - **Salah 5× (K-6 = a)** atau PIN sudah `locked` (mis. dibuka ulang sebelum keluar selesai): `signOutAction({ keepLocalData: true })` lalu muat ulang ke `/sign-in?pinLocked=1` dengan pesan. IndexedDB dan PIN **dipertahankan**. Menunggu logout maksimal 8 detik (`FORCED_SIGN_OUT_TIMEOUT_MS`) agar jaringan menggantung tidak mengurung pengguna; sesi lokal sudah kosong.
  - **`resetFailures()`** dipanggil `establishSession({ interactive: true })` setelah `ensureOwner`: hitungan salah kembali 0 hanya setelah masuk ulang dengan **sandi**. Refresh lewat cookie tidak mereset (kalau tidak, batas 5× bisa dilewati). Bila pemilik berganti, PIN lama sudah terhapus oleh `ensureOwner`.
  - "Keluar" manual = keluar biasa (konfirmasi, data lokal dihapus, butuh internet). Dinonaktifkan saat offline.
- **PIN wajib (K-5 = a):** lihat §3.6. Sebelum PIN ada hanya `/security` dan `/profile` yang terbuka.
- **Buka offline (D-18):** `refreshSession()` → `offline` (tanpa respons atau 5xx) **dan** `getCachedSessionUser()` ada **dan** PIN ada (`openOffline`, `src/lib/auth/offline.ts`) → profil dipasang ke store (`restoreOfflineUser`, status tetap `offline`, tanpa access token), dan aplikasi terbuka **terkunci** (cold start). Setelah PIN benar app berjalan baca-saja dari IndexedDB. Syarat lain (tanpa profil cache, tanpa PIN, atau penyimpanan tak terbaca) → `/sign-in?offline=1`.
  - Sinkron (`createSyncRunner`) menunggu `status === 'authenticated'`, jadi ditahan selama `offline`.
  - `useSessionRecovery()` (`src/lib/lock/recovery.ts`): selama `offline`, event `online` memicu `refreshSession()`. `authenticated` → lanjut normal; `anonymous` → `/sign-in?redirect=`; masih gagal → tetap baca-saja. Berjalan juga saat layar kunci tampil. Guard rute juga mencoba refresh lagi pada setiap navigasi selama `offline`.
- **Batas ancaman:** gerbang adalah penghalang UI untuk orang yang memegang perangkat terbuka. Data di IndexedDB dan access token di memori tidak dienkripsi; pengguna yang bisa menjalankan JS di origin atau membuka DevTools melewati gerbang (§3.8 menjelaskan batas PIN). Data yang belum tersimpan di dalam halaman (isian form) hilang saat terkunci karena halaman dilepas.
- **Tes:** `test/routes/lock-gate.test.tsx` (rute nyata, IndexedDB palsu, PBKDF2 sungguhan; jam palsu untuk idle 60 detik), `test/lib/lock/{triggers,gate,recovery}.test.tsx`, `test/components/lock/lock-screen.test.tsx`, `test/lib/auth/lock-session.test.ts`. Di bawah jam palsu PBKDF2 (thread pool Node) tidak ikut maju, jadi tes idle membuka gerbang lewat store.

### 3.10 Pengikatan data lokal ke pemilik sesi (`src/lib/db/owner.ts`)

- **Masalah:** IndexedDB (cache akun/kategori, antrean sinkron, PIN, cache profil) tidak ikut hilang saat sesi berakhir. Pengguna lain yang masuk di perangkat yang sama tidak boleh melihatnya.
- **Mekanisme:** `kv['session.owner']` berisi id pemilik seluruh isi DB. `establishSession` (login, daftar, refresh) memanggil `ensureOwner(user.id)` **sebelum** sesi dipasang ke store:
  - pemilik sama → tidak ada yang berubah (data, antrean, dan PIN dipertahankan);
  - pemilik berbeda **atau belum tercatat** → semua store dikosongkan dan pemilik baru ditulis, dalam **satu transaksi** (tanpa jendela data setengah terhapus, aman antar-tab).
- Setelah itu `cacheSessionUser(user)` menyimpan `UserDto` di `kv['session.user']` untuk buka offline (§3.9). Penulisan hanya bila `user.id` = pemilik tercatat; `getCachedSessionUser()` mengembalikan `undefined` bila id cache tidak sama dengan pemilik.
- **Gagal tertutup:** bila pengikatan gagal (IndexedDB error), `establishSession` melempar dan sesi tidak dipasang. `loginAction`/`registerAction` melaporkan `LOCAL_DATA_ERROR_MESSAGE`. Tanpa IndexedDB sama sekali (`indexedDB` tidak ada) tidak ada data lokal yang perlu diikat, jadi dilewati.
- **Serialisasi lintas tab:** `loginAction`/`registerAction` menjalankan `POST` + `establishSession` di bawah Web Lock yang sama dengan refresh dan logout (`AUTH_LOCK_NAME`; tanpa Web Locks tetap berjalan tanpa serialisasi). Tidak ada lock bersarang: `establishSession` tidak me-refresh, dan `performRefresh` memanggilnya dari dalam lock miliknya sendiri. Dua tab yang masuk sebagai pengguna berbeda hampir bersamaan jadi bergiliran: pemegang lock **terakhir** menjadi pemilik DB (data pengguna sebelumnya dikosongkan) dan sesinya disiarkan lewat BroadcastChannel, jadi tab yang kalah ikut memakai sesi pemilik tercatat.
- Cache query (TanStack) dikosongkan otomatis oleh `#/lib/query` saat id pengguna di store berubah atau menjadi kosong (§3.5).

## 4. PWA & offline

### 4.1 Service worker (`vite-plugin-pwa`, strategi `generateSW`)

- Konfigurasi ada di `vite.config.ts` (`VitePWA`). SW hanya dibangun di `pnpm build`. Cek PWA dan offline lewat `pnpm build && pnpm preview`, bukan `pnpm dev`.
- **`registerType: 'prompt'` (A-8).** SW baru menunggu dalam status `waiting` sampai pengguna menekan "Muat ulang" di `PwaUpdatePrompt` (`src/components/pwa/pwa-update-prompt.tsx`, dirender di `__root`). Dengan begitu pembaruan tidak memotong isian yang sedang diketik. Tombol "Nanti" menunda; versi baru aktif setelah semua tab ditutup. Setelah instalasi pertama, prompt yang sama menampilkan "Aplikasi siap dipakai saat offline."
- **Registrasi** lewat `useRegisterSW` dari `virtual:pwa-register/react` (`injectRegister: null`, tanpa skrip registrasi tambahan). Kegagalan registrasi dikirim ke Sentry/GlitchTip (`captureException`).
- **Precache = app shell saja.** `globPatterns: **/*.{js,css,html,svg,png}` dan manifest. Navigasi offline dijawab `/index.html` (`navigateFallback`).
- **`/api` tidak pernah di-cache.** Tidak ada `runtimeCaching`, sehingga SW tidak menyimpan respons API apa pun (data pribadi). `navigateFallbackDenylist: [/^\/api\//]` mencegah navigasi ke `/api/...` dijawab `index.html`. Data offline pengguna disimpan di IndexedDB (§4.6), bukan di Cache Storage. **Jangan** menambahkan `runtimeCaching` untuk `/api`.
- `cleanupOutdatedCaches: true` membersihkan precache versi lama setelah SW baru aktif.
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
- **Shortcut (F05-7):** `{ name: 'Catat pengeluaran', short_name: 'Catat', url: '/?aksi=catat' }`. Beranda belum membaca `?aksi=catat` di Sprint 1. Pembukaan form pencatatan dari parameter ini dikerjakan bersama F05 (S2).
- **`index.html`:** `lang="id"`, judul "Batas Harian", `viewport-fit=cover` (mengaktifkan `env(safe-area-inset-*)` di `AppShell`), `theme-color`, `apple-touch-icon`, serta meta `apple-mobile-web-app-*` dan `mobile-web-app-capable`.
- Banner "pasang aplikasi" ditunda ke S4 bersama F10.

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

- **DB `batas-harian` v1** (`schema.ts`). Semua store Sprint 1 dibuat di v1:
  - `accounts` (keyPath `id`, isi `AccountDto`)
  - `categories` (keyPath `id`, index `kind`, isi `CategoryDto`)
  - `outbox` (keyPath `clientId`, index `status` dan `createdAt`)
  - `kv` (key di luar nilai, nilai bebas, mis. `session.user`, `lock.pin`)
  - Perubahan skema: naikkan `DB_VERSION` dan tambahkan blok `if (oldVersion < N)` di `upgradeSchema`. Jangan mengubah blok lama.
- **Koneksi** (`database.ts`): `getDb()` membuka satu koneksi per tab secara lazy. Saat tab lain menaikkan versi (`blocking`), koneksi dilepas. Saat koneksi ditutup paksa oleh browser (`terminated`), koneksi dibuka ulang di pemakaian berikutnya. Kegagalan buka tidak di-cache. `closeDb()` menutup koneksi.
- **API store** (`stores.ts`):
  - `getAll/put/remove/replaceAll(store, …)` untuk `accounts` dan `categories`. `replaceAll` mengganti seluruh isi dalam satu transaksi (cache hasil GET).
  - `kvGet<T>/kvSet/kvDelete`. Nilai tidak divalidasi; pemanggil menjamin tipenya.
  - `clearAllUserData()` mengosongkan **semua** store, termasuk outbox dan kv (PIN, cache sesi), dalam satu transaksi. Dipakai saat keluar dan hapus akun.

### 4.7 Antrean sinkron (D-17, `src/lib/db/outbox.ts`)

- Operasi: `{ clientId, entity, id, baseVersion, data | deleted: true, status, attempts, lastError, createdAt }`.
  - `clientId` = `crypto.randomUUID()` per operasi (kunci dedup `duplicate` di server).
  - `baseVersion` = versi server yang diedit, `null` untuk operasi buat baru.
  - `createdAt` (ISO) naik ketat per DB, sehingga urutan kirim = urutan antre, termasuk pada milidetik yang sama atau saat jam perangkat mundur.
- Status: `pending → sending → created | updated | deleted | duplicate | conflict | rejected`. Push yang gagal mengembalikan operasi ke `pending` dengan `lastError`.
- Fungsi: `enqueue`, `listPending(limit?)` (FIFO), `countPending()` (= `pending` + `sending`, untuk penanda "belum tersinkron"), `markSending` (klaim, `attempts + 1`), `markResult`, `markFailed`, `requeueSending` (operasi `sending` yatim dari tab yang tertutup).
- Operasi yang sudah dibalas server tetap disimpan dengan statusnya. Pembersihan dan penanganan `conflict`/`rejected` di UI dibuat di Sprint 2.

### 4.8 Runner sinkron (`src/lib/sync/runner.ts`)

- `createSyncRunner({ push, isOnline, isAuthenticated, baseDelayMs?, maxDelayMs?, batchSize? })` → `{ run, start, stop, getRetryDelay }`.
  - `push(operations)` mengirim batch dan mengembalikan `{ clientId, status, error? }[]`. Melempar bila request gagal. Implementasi transaksi diisi di Sprint 2. **Di Sprint 1 runner belum dinyalakan.**
  - `start()` memasang pemicu `online` dan `visibilitychange` (saat `visible`), lalu menjalankan sekali. `stop()` melepas pemicu dan membatalkan retry. `run()` adalah pemicu manual dan tidak pernah reject.
- Hanya berjalan bila `isAuthenticated() && isOnline()` (D-18: sinkron menunggu refresh berhasil). Kondisi dicek ulang di antara batch, jadi keluar di tengah sinkron menghentikan pengiriman batch berikutnya.
- Alur satu putaran: `requeueSending` → ulangi { `listPending(batchSize)` → `markSending` → `push` → `markResult` } sampai antrean kosong. Operasi tanpa balasan dianggap gagal.
- **Single-flight:**
  - Dalam satu tab, pemicu selama sinkron berjalan tidak memulai push kedua. Pemicu itu menambah satu putaran setelah putaran berjalan selesai, agar operasi yang baru diantre ikut terkirim.
  - Lintas tab memakai `navigator.locks` (`batas-harian:sync`, `ifAvailable`). Tab yang tidak mendapat kunci melewatkan gilirannya. Tanpa Web Locks, hanya single-flight per tab; pengiriman ganda lintas tab ditangani server lewat `duplicate`.
- **Backoff:** setiap kegagalan menjadwalkan retry `min(baseDelayMs · 2^(n−1), maxDelayMs)` (bawaan 1 detik s.d. 5 menit). Hitungan direset hanya bila putaran benar-benar berjalan dan berhasil; kalah kunci lintas tab tidak mereset backoff dan tidak menjadwalkan retry. Retry yang jatuh saat offline atau belum login dilewati; event `online` memicu lagi.

### 4.9 Catatan tes IndexedDB

`fake-indexeddb` butuh `structuredClone`, yang tidak tersedia di jsdom. Tes IndexedDB mengimpor `test/lib/db/structured-clone.ts` (shim `node:v8`) sebelum `import 'fake-indexeddb/auto'` per file. Environment `node` tidak dipakai karena `test/setup.ts` mengakses `window`.

## 5. Engine batas harian

- Sumber kanonik: `be-keuangan/src/shared/budget-engine/` (D-07). Salinan FE di `src/shared/budget-engine/` diisi hanya lewat `scripts/sync-engine.sh <fe-keuangan>`. Jangan diedit manual.
- Berkas: `budget-engine.ts`, `fixtures.json`, `ENGINE_SHA256`.
- Tes paritas `test/shared/budget-engine/parity.test.ts` menjalankan seluruh kasus fixtures (60 kasus) dan mencocokkan sha256 kedua berkas dengan `ENGINE_SHA256`.
- ESLint mengabaikan `src/shared/budget-engine/**`. `.gitattributes` memberi `-text` pada direktori ini agar byte tidak diubah.

## 6. Kontrak API dan error

- **Tipe kontrak** ada di `src/types/api/{auth,user,account,category}.ts` dan wajib sama persis dengan kontrak BE (sprint1-breakdown §2.2). `UserDto` membawa `username` (D-25). Envelope sukses `Response<T>` / `ListResponse<T>` dan `ErrorResponse` ada di `src/types/response.ts`. `ErrorResponse.path` opsional karena cabang 400 LazyNest tidak mengirimnya.
- **`ApiError`** (`src/lib/errors/api-error.ts`) membungkus error axios:
  - `isValidationError()` → `type === 'validationError'` (400).
  - `isAuthenticationError()` → status 401.
  - `isConflict()` → status 409 (mis. `emailTaken`, `usernameTaken`, `accountNameTaken`).
  - `isServerError()` → status ≥ 500. `isNetworkError()` → tidak ada respons terstruktur (`type: 'network_error'` buatan FE).
  - `hasErrorCode(code)` hanya menerima `ErrorCode` dari katalog.
- **Peta pesan** (`src/lib/errors/map.ts`): `errorMessages` memetakan katalog kode BE (§2.5) dan kode constraint class-validator (`isEmail`, `minLength`, `matches`, `isTimeZone`, dst.) ke pesan Bahasa Indonesia. Kode tak dikenal jatuh ke `detail` dari BE, lalu ke fallback. Kode baru di BE wajib ditambahkan di sini.

## 7. Kerangka layar

- Rute grup `(authenticated)` dirender di dalam `AppShell` (`src/components/layout/app-shell.tsx`): satu kolom `max-w-md` di tengah, mobile-first, dengan padding `env(safe-area-inset-*)` untuk poni dan home indicator. Efektif penuh di perangkat setelah `index.html` memakai `viewport-fit=cover`.
- Navigasi bawah (`BottomNav`) dibentuk dari `NAV_ITEMS` (`src/components/layout/nav-items.ts`): Beranda, Akun, Kategori, Profil. Komponen **disembunyikan bila item < 2**. Item fitur ditambahkan di `NAV_ITEMS`, bukan di komponen. Item `/` aktif hanya pada path persis. Keamanan (`/security`) tidak punya tab; dibuka dari Profil.
- Daftar rute: `(auth)` = `/sign-in`, `/sign-up` (publik); `(authenticated)` = `/`, `/accounts`, `/categories`, `/profile`, `/security`. Guard dan gerbang kunci: §3.6 dan §3.9.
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
- Search param (`validateSearch`): `redirect` (path internal saja, `parseRedirect` di `-components/redirect.ts`; tautan peralihan ikut membawanya; setelah sukses `navigate({ href: redirect ?? '/' })`), `offline=1` (pesan `NETWORK_ERROR_MESSAGE`, `role="status"`), `pinLocked=1` (§3.9), dan `deleted=1` (diisi Profil setelah akun dihapus → pesan "Akunmu sudah dihapus…"; menggantikan pesan offline bila keduanya ada).
- **Masuk:** satu field "Email atau username" (di-trim) + "Kata sandi" → `loginAction`. Tombol nonaktif sampai kedua field terisi. Kegagalan (`invalidCredentials`, `tooManyRequests`, jaringan) tampil sebagai satu pesan form (`role="alert"`) dari `result.message`.
- **Daftar:** email, username, nama, kata sandi → `registerAction`.
  - Username otomatis huruf kecil saat mengetik; petunjuk pola 3–30 `[a-z0-9_.]` di bawah field.
  - Validasi klien (`-components/validation.ts`) mencerminkan kontrak: email berformat, username `^[a-z0-9_.]{3,30}$`, nama 1–100 (di-trim), sandi 8–128. Dijalankan saat kirim; error per field dan fokus pindah ke field pertama yang salah; error satu field hilang saat field itu diketik.
  - Error server dipetakan per field lewat `attr` (`-components/register-errors.ts`): `emailTaken` → email, `usernameTaken` → username (keduanya bisa muncul sekaligus), `matches`/panjang → pesan konteks field. Error tanpa `attr` (429, 5xx, jaringan) tampil sebagai pesan form.
- Kirim ganda dicegah dengan ref (`submittingRef`), bukan hanya state, karena dua event submit dalam satu tick belum melihat state baru. Tombol memakai `loading` (`aria-busy`) dan tetap terkunci sampai navigasi.
- `PasswordField` (TextField + tombol tampil/sembunyikan sandi, `aria-pressed`, target sentuh 44 px). Tes: `test/routes/auth`; `data-testid` `identifier-input`, `password-input`, `submit-button` dipakai tes rute dan dipertahankan.

### 7.5 Beranda (`/`, `src/routes/(authenticated)/-components/home-page.tsx`)

- Beranda Sprint 1 **tanpa angka anggaran**: engine batas harian dipakai di Sprint 2. Isi, dari atas:
  - Sapaan dengan nama pengguna (store sesi).
  - **Total saldo** akun aktif + jumlah akun aktif (`BigNumber`, `formatRupiah`), dari `useAccounts()`. Tanpa akun aktif: `EmptyState` "Mulai dari akun pertamamu" dengan tautan ke `/accounts`. Data dari cache perangkat (offline) diberi catatan. Gagal memuat: pesan dengan tombol "Coba lagi".
  - **Kategori aktif**: jumlah fleksibel dan tetap, dari `useCategories()` (kategori diarsipkan tidak dihitung).
  - Dua tautan aksi cepat: Kelola akun, Kelola kategori.
  - Satu kalimat bahwa batas harian tampil setelah anggaran bulanan tersedia.
- Beranda tidak punya kueri sendiri: memakai hook akun dan kategori yang sama dengan layarnya (cache query dibagi, jadi berpindah layar tidak menambah request bila data masih segar). Parameter `?aksi=catat` dari shortcut PWA (§4.2) belum dibaca; F05 (S2).

### 7.6 Layar akun / dompet (`/accounts`, F04)

- **Rute:** `src/routes/(authenticated)/accounts/index.tsx` → `AccountsPage` (`-components/accounts-page.tsx`). Form tambah/ubah adalah `Sheet` (`-components/account-form-sheet.tsx`), bukan rute terpisah.
- **Kode data** (`src/lib/accounts/`): `api.ts` (`fetchAccounts`, `createAccount`, `updateAccount`, `sortAccounts`, tipe `AccountInput`/`AccountPatch`), `queries.ts` (`useAccounts`, `useCreateAccount`, `useUpdateAccount`; query key `['accounts']`), `form.ts` (`validateAccountForm`, `diffAccount`, `toAccountFormErrors`), `icons.tsx`, `account-types.ts`.
- **Satu GET untuk semua tampilan:** `GET /accounts?status=all&isPaginate=false&orderBy=createdAt:ASC` dipanggil sekali; pemisahan aktif/diarsipkan dan total saldo dihitung di klien, sehingga satu cache IndexedDB melayani kedua tampilan. Total saldo = jumlah `balance` akun **aktif** (S1: `balance == openingBalance`; S2 mengganti rumusnya tanpa mengubah layar).
- **Offline (A-11): baca-saja dari cache, mutasi dinonaktifkan.**
  - Setiap GET sukses mengganti isi store `accounts` (`replaceAll`); gagal menulis cache tidak menggagalkan tampilan.
  - `fetchAccounts` membaca cache bila `navigator.onLine === false` **atau** request tidak mendapat respons terstruktur (`ApiError.isNetworkError()`). Error terstruktur (4xx/5xx) dilempar dan tampil sebagai state error dengan "Coba lagi", bukan diam-diam diganti cache.
  - Hasil query `{ accounts, source: 'network' | 'cache' }`. Mutasi hanya aktif bila `online && source === 'network'`; selain itu tombol tambah nonaktif dengan pesan (`role="status"`, `aria-describedby`) dan baris tidak bisa diketuk.
  - Query memakai `networkMode: 'always'` (tanpa itu TanStack menunda query offline dan cache tak pernah dibaca). Pemuatan ulang saat koneksi kembali dipicu hook lewat `useOnlineStatus`, **bukan** `refetchOnReconnect`: `onlineManager` TanStack menganggap aplikasi online sejak awal, jadi tab yang dibuka saat offline tidak memicu refetch pada event `online` pertama.
  - Setelah mutasi sukses, respons server disisipkan ke cache query (`setQueryData`) dan IndexedDB (`put`); tidak ada GET ulang.
- **Form:** nama (1–50, di-trim), tipe (`SegmentedControl` tunai/bank/e-wallet), saldo awal (`RupiahInput`, integer ≥ 0), ikon (radio grid `IconPicker`).
  - Ikon form baru mengikuti tipe sampai pengguna memilih ikon sendiri.
  - `PATCH` hanya mengirim field yang berubah (`diffAccount`); tanpa perubahan, form menutup tanpa request. Penting untuk S2, saat `openingBalance` mungkin dikunci setelah ada transaksi.
  - Error server dipetakan per field lewat `attr` + peta `src/lib/errors` (mis. 409 `accountNameTaken` di `name`); sisanya pesan umum.
- **Arsip:** dari form ubah, "Arsipkan akun" / "Buka arsip" membuka `ConfirmDialog`, lalu `PATCH { archived }`. Akun arsip tidak dijumlahkan di total dan tersembunyi sampai toggle "Tampilkan diarsipkan (n)" dinyalakan. **Tidak ada tombol hapus** (K-3); `DELETE /accounts/:id` dan 409 menyusul di S2.
- **Set ikon** (`ACCOUNT_ICONS`): `wallet`, `cash`, `bank`, `card`, `ewallet`, `coins`, `safe`, `briefcase`, `home`, `chart`. Nilai `key` tersimpan di server (`AccountDto.icon`, pola `^[a-z0-9-]{1,32}$`), jadi **jangan mengubah atau menghapus key yang ada**; hanya boleh menambah. Key tak dikenal digambar sebagai ikon dompet. `icons.test.tsx` menjaga keunikan dan kecocokan pola BE.

### 7.7 Layar kategori (`/categories`, F06)

- **Rute** `src/routes/(authenticated)/categories/index.tsx` (+ `-components/`). Data di `src/lib/categories/`: `api.ts` (`loadCategories`, `createCategory`, `updateCategory`, `setCategoryArchived`), `queries.ts` (`useCategories`, `useSaveCategory`, `useArchiveCategory`), `group.ts` (pemisahan per `kind`, urut nama), `form.ts` (validasi klien, `buildPatch`), `errors.ts`.
- **Tidak ada tombol hapus** (K-3): hanya arsip / buka arsip lewat `PATCH { archived }` dari sheet ubah.
- **Pengambilan data:** satu `GET /categories?status=all&isPaginate=false` (`limit` BE maksimal 100 dan jumlah kategori per pengguna kecil). Aktif/diarsipkan disaring di klien (toggle "Tampilkan yang diarsipkan"), jadi toggle tetap bekerja offline.
- **Cache dan offline (A-11):** GET sukses menimpa store `categories` (`replaceAll`). Gagal karena **jaringan** dan store tidak kosong → daftar dari IndexedDB (`source: 'cache'`), layar **baca-saja** (tombol Tambah nonaktif, baris tidak bisa diketuk, catatan "Mode baca-saja"). Store kosong → layar error dengan "Coba lagi". Error server (4xx/5xx) tidak jatuh ke cache.
  - `networkMode: 'always'` dan `retry: false` agar fungsi query jalan saat `navigator.onLine === false` dan kegagalan jaringan tidak diulang tiga kali. Saat koneksi kembali sementara data masih dari cache, daftar diambil ulang otomatis.
  - Mutasi tidak diantrekan: kegagalan jaringan tampil sebagai pesan di sheet. Sukses → respons ditulis ke IndexedDB dan cache query, tanpa GET ulang.
- **`kind` dan batas harian (BR-2):** daftar dibagi "Fleksibel" (dihitung dalam batas harian) dan "Tetap" (tagihan rutin, tidak dihitung), masing-masing dengan kalimat bantu yang juga muncul di form. BE menyemai 11 kategori bawaan saat registrasi (6 fleksibel, 5 tetap, D-23).
- **Jatah bulanan** (`monthlyLimit`) opsional untuk kedua jenis: kosong dikirim `null`, harus integer ≥ 1. Validasi Σ jatah ≤ F baru di Sprint 2 (D-11).
- **Ubah:** `PATCH` hanya berisi field yang berubah; tanpa perubahan, sheet menutup tanpa API.
- **Error:** 409 `categoryNameTaken` → field nama (walau `attr` kosong); error validasi BE dipetakan per field lewat `src/lib/errors/map.ts`; jaringan → `NETWORK_ERROR_MESSAGE`. Keadaan kosong (akun lama/uji tanpa kategori) → `EmptyState` dengan aksi tambah.

### 7.8 Halaman Profil (`/profile`, `src/routes/(authenticated)/profile`, `src/lib/profile`)

- Satu kolom: **Akun** (nama, username, email read-only), **Preferensi** (zona waktu, tanggal mulai periode), **Keamanan** (tautan ke `/security`), **Sesi** (Keluar), **Zona berbahaya** (Hapus akun). Aksinya: `signOutAction` dan `deleteAccountAction` (§3.2).
- Formulir mengirim `PATCH /me` hanya dengan field yang berubah (`diffProfile`), dinormalisasi seperti BE (trim nama; username trim + huruf kecil). Error server dipetakan per field lewat `attr` (`usernameTaken` selalu ke field username), sisanya pesan umum (`mapProfileError`).
- Zona waktu: Asia/Jakarta, Asia/Makassar, Asia/Jayapura di atas, lalu `Intl.supportedValuesOf('timeZone')` (tanpa dukungan Intl hanya tiga zona Indonesia). Tanggal mulai periode 1–31 dengan keterangan clamp D-06 dan catatan "berlaku untuk periode berikutnya" (A-6; logika efeknya di S2/S3).
- Halaman menampilkan profil dari store sesi dan menyegarkannya dari `GET /me` saat dibuka (online dan masih ada pengguna di store). Isian yang belum disentuh ikut diperbarui; isian yang sedang diedit tidak ditimpa. Offline: baca-saja; simpan, keluar, dan hapus akun dinonaktifkan.
- Setelah keluar atau hapus akun, dokumen dimuat ulang penuh ke `/sign-in` (`profileNavigation.toSignIn`) agar seluruh state memori terbuang; hapus akun menambahkan `?deleted=1`. Kueri `/me` dinonaktifkan begitu pengguna hilang dari store: cache query dikosongkan saat sesi berakhir, dan pengambilan ulang tanpa token akan menghasilkan 401 yang memicu pengalihan `?redirect=/profile`, menimpa pengalihan keluar.

## 8. Verifikasi manual terhadap API nyata

Dilakukan sebelum merge Sprint 1 (S1-FE-13). Jangan memakai server dev yang sedang dipakai pengembang lain.

- **Instance API kedua dengan DB sendiri:** di repo BE, `DATABASE_NAME=<db> pnpm migration:run`, lalu `PORT=3201 CORS_ORIGINS=http://localhost:3113 DATABASE_NAME=<db> node dist/main` (jalankan `pnpm build` bila `dist` tertinggal). FE: `API_URL=http://localhost:3201/api/v1 pnpm exec vite dev --port 3113`. Origin FE harus sama persis dengan `CORS_ORIGINS` (cookie refresh memakai credentials). Hati-hati mematikan proses: jangan `pkill -f dist/main`, itu juga mengenai `nest start --watch` milik orang lain; matikan lewat PID.
- **Alur yang dijalankan:** daftar (dengan username) → buat PIN (dua langkah) → tambah akun → kategori bawaan 11 (6 fleksibel, 5 tetap) → diam 60 detik → layar kunci → PIN salah lalu benar → muat ulang (cold start, terkunci lagi) → keluar → masuk dengan **username** → PIN dibuat ulang (data lokal dan PIN terhapus saat keluar; akun dan kategori kembali dari server) → hapus akun (sandi salah ditolak, sandi benar → `/sign-in?deleted=1`) → IndexedDB `batas-harian` kosong di semua store (`accounts`, `categories`, `kv`, `outbox`) dan tidak ada cookie yang terbaca JS.
- **Pemeriksaan PWA** (`pnpm build && pnpm preview`): manifest tersaji di `/manifest.webmanifest`, `sw.js` terdaftar dan mengontrol halaman, app shell di-precache, tidak ada `runtimeCaching` untuk `/api` (§4.1).
