# Dokumentasi Teknis — fe-keuangan

Dokumen hidup. Perbarui untuk perubahan arsitektural: service worker/offline, sinkronisasi, auth flow, Web Push, pola lintas fitur.

## 1. Stack

React 19, Vite 8, TanStack Router (file-based) + Query, Zustand, Tailwind 4, Jest 30 + Testing Library, Sentry/GlitchTip. Asal: `frontend-boilerplate-tsr`.

PWA dan offline: `vite-plugin-pwa` + `workbox-window` (service worker), `idb` (IndexedDB), dan `fake-indexeddb` (dev, tes). Daftar dependensi Sprint 1 dibekukan setelah wave G1. Dependensi baru dieskalasi ke tech lead.

## 2. Konfigurasi

Lihat `.env.example`. Dev: `API_URL=http://localhost:3001/api/v1`. FE dan API wajib same-site agar cookie refresh HttpOnly terkirim (DECISIONS D-18).

## 3. Autentikasi

_Diisi oleh subtask F01 (FE)._ Target: D-18 (token di memori + cookie HttpOnly), D-19 (PIN lokal; passkey dan Google Sign-In dihapus oleh D-25). Masuk memakai email **atau** username (D-25).

## 4. PWA & offline

_Diisi oleh subtask kerangka PWA._ Target: manifest + ikon + shortcut "Catat pengeluaran", service worker precache app shell, `navigator.storage.persist()`, IndexedDB untuk data pengguna & antrean sinkron (D-17).

## 5. Engine batas harian

`src/shared/budget-engine/` = salinan identik dari BE, dijaga hash `ENGINE_SHA256` (D-07).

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
- Navigasi bawah (`BottomNav`) dibentuk dari `NAV_ITEMS` (`src/components/layout/nav-items.ts`) dan **disembunyikan bila item < 2**. Sprint 1 awal hanya berisi Beranda. Item fitur ditambahkan di `NAV_ITEMS`, bukan di komponen. Item `/` aktif hanya pada path persis.
- Beranda menampilkan empty state sampai anggaran bulanan (F02) tersedia.
