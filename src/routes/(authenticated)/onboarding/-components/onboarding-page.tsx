import { useNavigate } from '@tanstack/react-router'
import { useState } from 'react'

import { Button, EmptyState } from '#/components/ui'
import { useAuth } from '#/lib/auth/context'
import { localDateIn } from '#/lib/daily-limit/today'
import { useOnboardingData } from '#/lib/onboarding/queries'

import { OnboardingFlow } from './onboarding-flow'

/**
 * Onboarding online-saja (A-14): saat offline atau data hanya dari cache,
 * alur tidak dibuka. Setelah terbuka, putus jaringan di tengah jalan tidak
 * membuang isian; tombol simpan melaporkan galat jaringan sendiri.
 */
export function OnboardingPage() {
  const navigate = useNavigate()
  const user = useAuth((store) => store.user)
  const data = useOnboardingData()
  const [entered, setEntered] = useState(false)
  const [today] = useState(() =>
    user ? localDateIn(user.timezone, new Date()) : null,
  )

  if (data.status === 'ready' && !data.readOnly && !entered) setEntered(true)

  const toHome = (
    <Button variant="secondary" onClick={() => void navigate({ to: '/' })}>
      Ke Beranda
    </Button>
  )

  if (data.status === 'error') {
    return (
      <EmptyState
        action={
          <Button variant="secondary" onClick={data.refetch}>
            Coba lagi
          </Button>
        }
        description="Periksa koneksi internet, lalu coba lagi."
        title="Penyiapan belum bisa dimuat"
      />
    )
  }

  if (data.status === 'loading' || user === null || today === null) {
    return (
      <div aria-busy="true" className="flex flex-col gap-4 pt-16" role="status">
        <span className="sr-only">Memuat…</span>
        <div className="mx-auto h-8 w-64 rounded-full bg-surface-muted motion-safe:animate-pulse" />
        <div className="h-14 rounded-control bg-surface-muted motion-safe:animate-pulse" />
      </div>
    )
  }

  if (data.readOnly && !entered) {
    return (
      <EmptyState
        action={toHome}
        description="Penyiapan awal menyimpan ke server, jadi butuh koneksi internet. Kamu tetap bisa mencatat transaksi dan melanjutkan nanti."
        title="Butuh koneksi internet"
      />
    )
  }

  return (
    <OnboardingFlow
      data={data}
      periodStartDay={user.periodStartDay}
      today={today}
    />
  )
}
