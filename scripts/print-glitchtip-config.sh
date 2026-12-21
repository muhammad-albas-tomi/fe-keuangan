#!/bin/sh
# Cetak konfigurasi GlitchTip yang efektif (hasil akhir .env, setelah
# GLITCHTIP_RELEASE ditimpa Dockerfile) dalam bentuk tabel, supaya kelihatan
# di log build. Dipanggil dari Dockerfile sebelum `pnpm run build`.
#
# Auth token SENGAJA tidak dicetak — log build kebaca banyak orang (Jenkins).
# Yang tampil cuma status terisi/kosong dan panjangnya.
#
# Usage: sh scripts/print-glitchtip-config.sh [path-ke-env]   (default: .env)

set -eu

ENV_FILE="${1:-.env}"
export ENV_FILE

set -a
# shellcheck disable=SC1090
. "./$ENV_FILE"
set +a

# Nilai kosong ditampilkan eksplisit, bukan kolom bolong.
val() { [ -n "$1" ] && printf '%s' "$1" || printf '(kosong)'; }

if [ -n "${PRIVATE_GLITCHTIP_AUTH_TOKEN:-}" ]; then
  TOKEN="(terisi, ${#PRIVATE_GLITCHTIP_AUTH_TOKEN} karakter, disembunyikan)"
else
  TOKEN='(kosong)'
fi

# Kondisi sama persis dengan yang dipakai vite.config.ts buat nyalain plugin.
if [ -n "${PRIVATE_GLITCHTIP_AUTH_TOKEN:-}" ] && [ -n "${GLITCHTIP_RELEASE:-}" ]; then
  UPLOAD='AKTIF'
else
  UPLOAD='NONAKTIF (butuh PRIVATE_GLITCHTIP_AUTH_TOKEN dan GLITCHTIP_RELEASE)'
fi

{
  printf '%s\t%s\t%s\n' 'GLITCHTIP_DSN' "$(val "${GLITCHTIP_DSN:-}")" 'client'
  printf '%s\t%s\t%s\n' 'GLITCHTIP_ENVIRONMENT' "$(val "${GLITCHTIP_ENVIRONMENT:-}")" 'client'
  printf '%s\t%s\t%s\n' 'GLITCHTIP_RELEASE' "$(val "${GLITCHTIP_RELEASE:-}")" 'client + upload'
  printf '%s\t%s\t%s\n' 'GLITCHTIP_RELEASE_PREFIX' "$(val "${GLITCHTIP_RELEASE_PREFIX:-}")" 'build'
  printf '%s\t%s\t%s\n' 'PRIVATE_GLITCHTIP_URL' "$(val "${PRIVATE_GLITCHTIP_URL:-}")" 'build'
  printf '%s\t%s\t%s\n' 'PRIVATE_GLITCHTIP_ORG' "$(val "${PRIVATE_GLITCHTIP_ORG:-}")" 'build'
  printf '%s\t%s\t%s\n' 'PRIVATE_GLITCHTIP_PROJECT' "$(val "${PRIVATE_GLITCHTIP_PROJECT:-}")" 'build'
  printf '%s\t%s\t%s\n' 'PRIVATE_GLITCHTIP_AUTH_TOKEN' "$TOKEN" 'build (secret)'
  printf '%s\t%s\t%s\n' 'Upload sourcemap' "$UPLOAD" 'turunan'
} | awk -F '\t' '
  function pad(t, n,   o) { o = t; while (length(o) < n) o = o " "; return o }
  function row(a, b, c) { print "| " pad(a, w[1]) " | " pad(b, w[2]) " | " pad(c, w[3]) " |" }
  BEGIN { split("Variabel|Nilai|Scope", h, "|") }
  { for (i = 1; i <= 3; i++) { r[NR, i] = $i; if (length($i) > w[i]) w[i] = length($i) } }
  END {
    for (i = 1; i <= 3; i++) if (length(h[i]) > w[i]) w[i] = length(h[i])
    sep = "+"
    for (i = 1; i <= 3; i++) { s = ""; for (j = 0; j < w[i] + 2; j++) s = s "-"; sep = sep s "+" }
    print "GlitchTip config (dari " ENVIRON["ENV_FILE"] ")"
    print sep
    row(h[1], h[2], h[3])
    print sep
    for (n = 1; n <= NR; n++) row(r[n, 1], r[n, 2], r[n, 3])
    print sep
  }'
