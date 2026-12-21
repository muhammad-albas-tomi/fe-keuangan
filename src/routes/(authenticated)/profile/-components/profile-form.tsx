import { useQueryClient } from '@tanstack/react-query'
import { useMemo, useState } from 'react'

import { Button, Select, TextField } from '#/components/ui'
import { updateSessionUser } from '#/lib/auth'
import { ApiError } from '#/lib/errors/api-error'
import { profileQueryKey, updateProfile } from '#/lib/profile/api'
import {
  PERIOD_START_DAYS,
  diffProfile,
  mapProfileError,
  toFormValues,
  validateProfile,
} from '#/lib/profile/form'
import type { ProfileField, ProfileFormErrors } from '#/lib/profile/form'
import { getTimeZoneOptions } from '#/lib/profile/timezones'
import type { UserDto } from '#/types/api/user'

const DAY_OPTIONS = PERIOD_START_DAYS.map((day) => ({
  value: String(day),
  label: `Tanggal ${day}`,
}))

export function ProfileForm({
  user,
  online,
}: {
  user: UserDto
  online: boolean
}) {
  const queryClient = useQueryClient()
  const baseline = toFormValues(user)
  const baselineKey = JSON.stringify(baseline)
  const [seenBaseline, setSeenBaseline] = useState(baseline)
  const [values, setValues] = useState(() => toFormValues(user))
  const [errors, setErrors] = useState<ProfileFormErrors>({})
  const [general, setGeneral] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [pending, setPending] = useState(false)
  const timeZoneOptions = useMemo(
    () => getTimeZoneOptions(user.timezone),
    [user.timezone],
  )

  // Profil sesi berubah dari luar (refresh, tab lain): isian yang belum
  // disentuh ikut diperbarui, isian yang sedang diedit dibiarkan.
  if (JSON.stringify(seenBaseline) !== baselineKey) {
    setSeenBaseline(baseline)
    setValues((current) => {
      const merged = { ...current }

      for (const field of Object.keys(baseline) as Array<ProfileField>) {
        if (current[field] === seenBaseline[field]) {
          merged[field] = baseline[field]
        }
      }

      return merged
    })
  }

  const isDirty = Object.keys(diffProfile(user, values)).length > 0

  function change(field: ProfileField, value: string) {
    setValues((current) => ({ ...current, [field]: value }))
    setErrors(({ [field]: _cleared, ...rest }) => rest)
    setSaved(false)
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaved(false)
    setGeneral(null)

    const found = validateProfile(values)

    setErrors(found)

    const changes = diffProfile(user, values)

    if (Object.keys(found).length > 0 || Object.keys(changes).length === 0) {
      return
    }

    setPending(true)

    try {
      const updated = await updateProfile(changes)

      queryClient.setQueryData(profileQueryKey, updated)
      await updateSessionUser(updated)
      setValues(toFormValues(updated))
      setSaved(true)
    } catch (error) {
      if (!(error instanceof ApiError)) throw error

      const mapped = mapProfileError(error)

      setErrors(mapped.fields)
      setGeneral(mapped.general)
    } finally {
      setPending(false)
    }
  }

  return (
    <form
      className="flex flex-col gap-8"
      noValidate
      onSubmit={(event) => void handleSubmit(event)}
    >
      <section
        aria-labelledby="profile-account"
        className="flex flex-col gap-4"
      >
        <h2
          className="text-sm font-semibold text-slate-500"
          id="profile-account"
        >
          Akun
        </h2>
        <TextField
          autoComplete="name"
          error={errors.name}
          label="Nama"
          name="name"
          value={values.name}
          onChange={(event) => change('name', event.target.value)}
        />
        <TextField
          autoCapitalize="none"
          autoComplete="username"
          autoCorrect="off"
          error={errors.username}
          hint="3–30 karakter: huruf kecil, angka, titik, atau garis bawah."
          label="Username"
          name="username"
          spellCheck={false}
          value={values.username}
          onChange={(event) =>
            change('username', event.target.value.toLowerCase())
          }
        />
        <TextField
          hint="Email tidak bisa diubah."
          label="Email"
          name="email"
          readOnly
          type="email"
          value={user.email}
        />
      </section>

      <section
        aria-labelledby="profile-preferences"
        className="flex flex-col gap-4 border-t border-slate-200 pt-6"
      >
        <h2
          className="text-sm font-semibold text-slate-500"
          id="profile-preferences"
        >
          Preferensi
        </h2>
        <Select
          error={errors.timezone}
          hint="Menentukan kapan hari berganti. Perubahan berlaku mulai hari berikutnya."
          label="Zona waktu"
          name="timezone"
          options={timeZoneOptions}
          value={values.timezone}
          onChange={(event) => change('timezone', event.target.value)}
        />
        <Select
          error={errors.periodStartDay}
          hint="Periode anggaran dimulai setiap tanggal ini. Untuk tanggal 29–31, bulan yang lebih pendek memulai periode di hari terakhir bulan itu. Perubahan berlaku untuk periode berikutnya."
          label="Tanggal mulai periode"
          name="periodStartDay"
          options={DAY_OPTIONS}
          value={values.periodStartDay}
          onChange={(event) => change('periodStartDay', event.target.value)}
        />
      </section>

      {general ? (
        <p className="text-sm text-red-600" role="alert">
          {general}
        </p>
      ) : null}
      {saved ? (
        <p className="text-sm text-teal-800" role="status">
          Perubahan disimpan.
        </p>
      ) : null}

      <Button
        disabled={!isDirty || !online}
        fullWidth
        loading={pending}
        loadingText="Menyimpan…"
        type="submit"
      >
        Simpan perubahan
      </Button>
    </form>
  )
}
