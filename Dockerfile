# --- Tahap 1: Build Stage ---
FROM node:24.22.1-alpine AS builder

# Sediakan `envsubst` (paket gettext) untuk generate security-headers.conf dari template
RUN apk add --no-cache gettext

WORKDIR /app

# Install dependencies. Dipisah jadi layer sendiri (sebelum COPY . .)
# supaya Docker cache install ini — cuma re-run kalau package.json/
# pnpm-lock.yaml/pnpm-workspace.yaml berubah, bukan tiap kali source code
# berubah. pnpm-workspace.yaml WAJIB ikut di-copy di sini (bukan nunggu
# COPY . . di bawah) karena isinya daftar `allowBuilds` — tanpa itu, pnpm
# nolak jalanin postinstall script (mis. @sentry/cli) dan install gagal.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./

# Versi pnpm TIDAK ditulis di sini (bukan `pnpm@latest`): `corepack enable`
# membaca field `packageManager` di package.json (versi + hash sha512),
# jadi build selalu pakai pnpm yang sama persis dengan yang dipakai lokal,
# dan hash-nya diverifikasi saat download. Makanya harus SETELAH COPY
# package.json — kalau sebelumnya, corepack belum bisa baca field itu.
# Mau upgrade pnpm? Ubah `packageManager` di package.json, bukan di sini.
RUN corepack enable && pnpm install --frozen-lockfile

COPY . .
COPY .env.production .env

# Release id GlitchTip (lihat vite.config.ts) — epoch time saat build,
# didapat langsung di dalam container (`date +%s`), jadi tidak butuh input
# apa pun dari HOST. Hasil akhirnya "${GLITCHTIP_RELEASE_PREFIX}@${EPOCH}" —
# prefix-nya dibaca dari .env.production, jadi gak perlu diketik ulang
# tiap build (kalau prefix kosong, release = epoch polos, tanpa "@").
RUN . ./.env; \
  RELEASE="${GLITCHTIP_RELEASE_PREFIX:+${GLITCHTIP_RELEASE_PREFIX}@}$(date +%s)"; \
  if grep -q '^GLITCHTIP_RELEASE=' .env; then \
  sed -i "s|^GLITCHTIP_RELEASE=.*|GLITCHTIP_RELEASE=${RELEASE}|" .env; \
  else \
  # append ke .env
  printf '\n%s\n' "GLITCHTIP_RELEASE=${RELEASE}" >> .env; \
  fi

# Log konfigurasi GlitchTip yang efektif (setelah release ditimpa di atas)
# dalam bentuk tabel. Auth token tidak dicetak, cuma status terisinya.
RUN sh scripts/print-glitchtip-config.sh .env

# Build app menjadi file statis
RUN pnpm run build

# Generate security-headers.conf dari template menggunakan nilai di
# .env.production. Whitelist variabel secara eksplisit ('${CSP_HEADER}')
# supaya envsubst TIDAK menyentuh variabel internal nginx yang formatnya
# sama ($uri, $host, dst). nginx.conf sendiri tidak perlu envsubst lagi
# karena tidak ada placeholder di dalamnya — dia cuma `include` file ini.
RUN set -a && . ./.env.production && set +a && \
  envsubst '${CSP_HEADER}' < nginx-config/security-headers.conf.template > nginx-config/security-headers.conf.generated

# --- Tahap 2: Nginx Server ---
FROM nginx:stable-alpine

# Copy hasil build dari stage builder ke folder nginx
COPY --from=builder /app/dist /usr/share/nginx/html

# nginx.conf statis, tidak lewat envsubst
COPY --from=builder /app/nginx-config/nginx.conf /etc/nginx/conf.d/default.conf

# Hasil generate security-headers.conf (satu-satunya file yang di-envsubst)
COPY --from=builder /app/nginx-config/security-headers.conf.generated /etc/nginx/snippets/security-headers.conf

EXPOSE 80

# Healthcheck: nembak /healthz (lihat nginx-config/nginx.conf) dari DALAM
# container, pakai wget bawaan busybox alpine (image ini tidak punya curl).
# 127.0.0.1, bukan `localhost`: nginx.conf kita cuma `listen 80` (IPv4),
# sedangkan localhost bisa di-resolve ke ::1 dan gagal konek.
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -q --spider http://127.0.0.1/healthz || exit 1


CMD [ "nginx", "-g", "daemon off;"]
