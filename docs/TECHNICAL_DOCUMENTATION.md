# Dokumentasi Teknis — fe-keuangan

Dokumen hidup. Perbarui untuk perubahan arsitektural: service worker/offline, sinkronisasi, auth flow, Web Push, pola lintas fitur.

## 1. Stack

React 19, Vite 8, TanStack Router (file-based) + Query, Zustand, Tailwind 4, Jest 30 + Testing Library, Sentry/GlitchTip. Asal: `frontend-boilerplate-tsr`.

## 2. Konfigurasi

Lihat `.env.example`. Dev: `API_URL=http://localhost:3001/api/v1`. FE dan API wajib same-site agar cookie refresh HttpOnly terkirim (DECISIONS D-18).

## 3. Autentikasi

_Diisi oleh subtask F01 (FE)._ Target: D-18 (token di memori + cookie HttpOnly), D-19 (PIN lokal + passkey).

## 4. PWA & offline

_Diisi oleh subtask kerangka PWA._ Target: manifest + ikon + shortcut "Catat pengeluaran", service worker precache app shell, `navigator.storage.persist()`, IndexedDB untuk data pengguna & antrean sinkron (D-17).

## 5. Engine batas harian

`src/shared/budget-engine/` = salinan identik dari BE, dijaga hash `ENGINE_SHA256` (D-07).
