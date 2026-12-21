// @tanstack/react-devtools hanya menyediakan build ESM sehingga tidak bisa
// di-resolve oleh Jest (CJS). Di test cukup diganti stub.
export function TanStackDevtools() {
  return <div data-testid="devtools" />
}
