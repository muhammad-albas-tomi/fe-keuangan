import { useQuery } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import { useEffect } from 'react'

import { noticeClass, pageTitleClass } from '#/components/ui/cx'
import { useOnlineStatus } from '#/hooks/use-online-status'
import { updateSessionUser } from '#/lib/auth'
import { useAuth } from '#/lib/auth/context'
import { fetchProfile, profileQueryKey } from '#/lib/profile/api'

import { DeleteAccountSection } from './-components/delete-account-section'
import { ProfileForm } from './-components/profile-form'
import { SecurityLink } from './-components/security-link'
import { SignOutSection } from './-components/sign-out-section'

export const Route = createFileRoute('/(authenticated)/profile/')({
  component: ProfilePage,
})

function ProfilePage() {
  const user = useAuth((store) => store.user)
  const online = useOnlineStatus()

  // Sesi menyimpan profil sejak masuk; ambil ulang agar perubahan dari
  // perangkat lain ikut tampil. Offline: tetap tampil dari data terakhir.
  const profile = useQuery({
    queryKey: profileQueryKey,
    queryFn: fetchProfile,
    // Tanpa pengguna (keluar/hapus akun sedang berlangsung) cache query
    // dikosongkan; jangan ambil ulang tanpa token, 401-nya memicu pengalihan
    // `?redirect=/profile` yang menimpa pengalihan keluar.
    enabled: online && user !== null,
    retry: false,
    staleTime: 0,
    refetchOnMount: 'always',
  })

  useEffect(() => {
    if (profile.data && !profile.isFetching) {
      void updateSessionUser(profile.data)
    }
  }, [profile.data, profile.isFetching])

  // Keluar atau hapus akun sedang berlangsung: layar akan dimuat ulang.
  if (!user) return null

  return (
    <div className="flex flex-col gap-8">
      <h1 className={pageTitleClass}>Profil</h1>

      {online ? null : (
        <p className={noticeClass} role="status">
          Kamu sedang offline. Profil tampil dari data terakhir; mengubah
          profil, keluar, dan hapus akun butuh internet.
        </p>
      )}

      <ProfileForm online={online} user={user} />
      <SecurityLink />
      <SignOutSection online={online} />
      <DeleteAccountSection online={online} />
    </div>
  )
}
