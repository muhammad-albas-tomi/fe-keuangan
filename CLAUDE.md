# CLAUDE.md — fe-keuangan

PWA mobile-first untuk aplikasi batas belanja harian. Dibangun dari `frontend-boilerplate-tsr` (React 19, Vite 8, TanStack Router/Query, Zustand, Tailwind 4, Jest + Testing Library). API: `be-keuangan`.

## Sumber kebenaran

- Kebutuhan: `docs/PRD.md`. Keputusan yang **mengalahkan** PRD: `docs/DECISIONS.md` (`D-xx`), salinan dari repo BE.
- Arsitektur & alur krusial: `docs/TECHNICAL_DOCUMENTATION.md`. Wajib diperbarui untuk perubahan service worker/offline, sinkronisasi, auth flow, Web Push, dan pola lintas fitur.
- Kontrak API: Scalar BE di `http://localhost:3001/api/iqro`. Jangan menebak bentuk endpoint.
- Desain: belum ada Figma (DECISIONS T-4). Ikuti PRD §8: Beranda menampilkan B_h sebagai elemen terbesar berwarna status, pencatatan 1 ketukan dari Beranda, ≤ 3 ketukan setelah nominal.
- Tidak ada task di Plane. ID task = kode fitur PRD (`F01`…) atau `S0-*`.

## Perintah

| Perintah                                            | Fungsi                                                               |
| --------------------------------------------------- | -------------------------------------------------------------------- |
| `pnpm dev`                                          | Dev server `http://localhost:3000`                                   |
| `pnpm build` / `pnpm preview`                       | Build produksi / pratinjau (cek PWA & offline di sini, bukan di dev) |
| `pnpm lint` / `pnpm format` / `pnpm check`          | ESLint / Prettier tulis / Prettier cek                               |
| `pnpm test` / `pnpm test -- test/path/file.test.ts` | Jest (`test/**`, mirror struktur `src/`)                             |
| `pnpm test:coverage`                                | Dipakai CI. Ambang global **90%**                                    |
| `pnpm test:e2e`                                     | Playwright (`e2e/**`), lihat `docs/TECHNICAL_DOCUMENTATION.md` §9    |
| `pnpm generate-routes`                              | Regenerasi `src/routeTree.gen.ts`                                    |

## Konvensi boilerplate

- Alias import `#/` → `src/`.
- Rute file-based di `src/routes/`: grup `(auth)` publik, grup `(authenticated)` terproteksi. Komponen lokal rute diletakkan di `-components/`.
- Data server: TanStack Query dengan `defaultQueryFn` (`src/lib/query`). HTTP: instance `api` di `src/lib/axios` (interceptor token + refresh antre). Error: `ApiError` (`src/lib/errors`) mengikuti format error LazyNest `{type, errors[], path}`.
- Env hanya prefix `API_`, `AUTH_`, `GLITCHTIP_` yang masuk bundle. **Jangan menaruh secret.** Daftarkan env baru di `.env.example` dan `test/env-mock.ts`.
- Tes untuk `src/x/y.ts` ada di `test/x/y.test.ts`.

## Aturan khusus proyek

- **Auth (D-18):** access token hanya di memori. Refresh token di cookie HttpOnly yang di-set API (`withCredentials`). Cookie auth bawaan boilerplate yang bisa dibaca JS harus dihapus, bukan dipakai.
- **Engine (D-07):** `src/shared/budget-engine/` adalah salinan dari BE. **Jangan diedit di sini.** Perbarui lewat `scripts/sync-engine.sh` di repo BE. Folder ini dikecualikan dari Prettier.
- **Offline:** data pengguna di IndexedDB. Transaksi lokal membawa `client_id` (UUID v4 dari `crypto.randomUUID()`) dan status sinkron.
- **Hanya online:** mutasi/unduhan yang butuh server dibungkus `onlineOnly` (`#/lib/query/online-only`), jangan membuat salinan baru.
- **Nominal:** integer rupiah (`number`, safe integer). Format tampilan `Intl.NumberFormat('id-ID')`. Jangan memakai float untuk perhitungan.

## Alur kerja (orkestrasi tim)

- Branch: `task/<fitur>-<slug>` → `feat/sprint-<n>` → `dev` → `main`. Commit Conventional Commits.
- Satu subtask = satu branch `task/*`, dikerjakan satu agent. Jangan menyentuh file di luar kepemilikan subtask.
- Selesai subtask: self-review di context baru → Gate B (manusia) → PR.
- Jangan menjalankan seluruh suite di tengah pekerjaan. Cukup tes file yang disentuh.
