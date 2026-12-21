/**
 * Hanya path internal yang boleh dipakai sebagai tujuan setelah masuk.
 * Menolak URL absolut, `//host` (protocol-relative), dan `/\host` yang
 * ditafsirkan browser sebagai host (open redirect).
 */
export function parseRedirect(value: unknown): string | undefined {
  return typeof value === 'string' && /^\/(?![/\\])/.test(value)
    ? value
    : undefined
}
