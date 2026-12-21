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

// Kerangka layar publik: satu kolom, selaras dengan AppShell (latar abu,
// kolom putih max-w-md) dan menghormati safe-area perangkat berponi.
export function AuthLayout({
  title,
  description,
  children,
  switchPrompt,
  switchLink,
}: AuthLayoutProps) {
  return (
    <div className="min-h-dvh bg-slate-100 text-slate-900">
      <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col bg-white px-6 pt-[max(env(safe-area-inset-top),2.5rem)] pr-[max(env(safe-area-inset-right),1.5rem)] pb-[max(env(safe-area-inset-bottom),1.5rem)] pl-[max(env(safe-area-inset-left),1.5rem)]">
        <p className="text-sm font-semibold tracking-wide text-teal-800">
          Batas Harian
        </p>
        <h1 className="mt-10 text-2xl font-semibold">{title}</h1>
        <p className="mt-1 text-sm text-slate-600">{description}</p>
        <div className="mt-8">{children}</div>
        <p className="mt-auto pt-8 text-center text-sm text-slate-600">
          {switchPrompt} {switchLink}
        </p>
      </main>
    </div>
  )
}

const LINK_CLASS =
  'inline-flex min-h-11 items-center px-1 font-medium text-teal-800 underline underline-offset-2 hover:text-teal-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700'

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
