import { Link } from '@tanstack/react-router'
import type { ReactNode } from 'react'

export interface AuthLayoutProps {
  title: string
  description: string
  children: ReactNode
  /** Kalimat + tautan peralihan masuk ↔ daftar. */
  switchPrompt: string
  switchLink: ReactNode
}

// Kerangka layar publik: satu kolom, selaras dengan AppShell (latar hijau
// tua di layar lebar, kolom krem max-w-md) dan menghormati safe-area
// perangkat berponi.
export function AuthLayout({
  title,
  description,
  children,
  switchPrompt,
  switchLink,
}: AuthLayoutProps) {
  return (
    <div className="min-h-dvh bg-brand text-ink">
      <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col bg-canvas px-6 pt-[max(env(safe-area-inset-top),2.5rem)] pr-[max(env(safe-area-inset-right),1.5rem)] pb-[max(env(safe-area-inset-bottom),1.5rem)] pl-[max(env(safe-area-inset-left),1.5rem)]">
        <div className="flex items-center gap-2.5">
          <LogoMark />
          <p className="text-base font-medium tracking-tight text-brand">
            Batas Harian
          </p>
        </div>
        <h1 className="mt-12 text-3xl font-light tracking-tight">{title}</h1>
        <p className="mt-2 text-base text-ink-muted">{description}</p>
        <div className="mt-8">{children}</div>
        <p className="mt-auto pt-8 text-center text-sm text-ink-muted">
          {switchPrompt} {switchLink}
        </p>
      </main>
    </div>
  )
}

const LINK_CLASS =
  'inline-flex min-h-11 items-center px-1 font-medium text-brand underline underline-offset-2 hover:text-brand-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand'

export function AuthSwitchLink({
  to,
  redirect,
  children,
}: {
  to: '/sign-in' | '/sign-up'
  redirect: string | undefined
  children: ReactNode
}) {
  return (
    <Link className={LINK_CLASS} search={{ redirect }} to={to}>
      {children}
    </Link>
  )
}

// Sama dengan `public/favicon.svg`: kotak hijau tua dengan tiga batang lime.
function LogoMark() {
  return (
    <svg aria-hidden="true" className="size-9" viewBox="0 0 100 100">
      <rect className="fill-brand" height="100" rx="22" width="100" />
      <rect
        className="fill-accent"
        height="11"
        rx="5.5"
        width="52"
        x="24"
        y="30"
      />
      <rect
        className="fill-accent"
        height="11"
        rx="5.5"
        width="38"
        x="24"
        y="44.5"
      />
      <rect
        className="fill-accent"
        height="11"
        rx="5.5"
        width="22"
        x="24"
        y="59"
      />
    </svg>
  )
}
