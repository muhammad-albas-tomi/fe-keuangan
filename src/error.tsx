import * as Sentry from '@sentry/react'
import type { ErrorComponentProps } from '@tanstack/react-router'
import { useEffect } from 'react'

export function Error({ error, reset }: ErrorComponentProps) {
  // Error yang nyampe ke sini (route loader/render, ditangkap
  // errorComponent di __root.tsx) TIDAK otomatis ke-capture Sentry —
  // beda dari error di event handler biasa (mis. tombol "Click Me" di
  // routes/index.tsx) yang ke-tangkap lewat window.onerror global.
  // useEffect + dep [error]: cuma report sekali per error, bukan tiap
  // re-render (mis. pas user klik "Try Again").
  useEffect(() => {
    Sentry.captureException(error)
  }, [error])

  return (
    <div className="p-8">
      <p>An error occurred. Please try again.</p>
      <button onClick={reset}>Try Again</button>
    </div>
  )
}
