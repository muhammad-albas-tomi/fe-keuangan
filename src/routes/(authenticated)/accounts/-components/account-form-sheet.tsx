import { useId, useState } from 'react'
import type { FormEvent } from 'react'

import {
  Button,
  ConfirmDialog,
  RupiahInput,
  SegmentedControl,
  Sheet,
  TextField,
} from '#/components/ui'
import { cx, focusRing, noticeClass } from '#/components/ui/cx'
import { useOnlineStatus } from '#/hooks/use-online-status'
import { ACCOUNT_TYPE_OPTIONS } from '#/lib/accounts/account-types'
import { useLocallyReferencedAccountIds } from '#/lib/accounts/local-references'
import {
  ACCOUNT_NAME_MAX_LENGTH,
  diffAccount,
  toAccountFormErrors,
  validateAccountForm,
} from '#/lib/accounts/form'
import type { AccountFormErrors, AccountFormField } from '#/lib/accounts/form'
import { DEFAULT_ICON_BY_TYPE } from '#/lib/accounts/icons'
import {
  useCreateAccount,
  useDeleteAccount,
  useUpdateAccount,
} from '#/lib/accounts/queries'
import { ApiError } from '#/lib/errors/api-error'
import type { AccountDto, AccountType } from '#/types/api/account'

import { IconPicker } from './icon-picker'

export interface AccountFormSheetProps {
  /** Akun yang diubah, atau `null` untuk akun baru. */
  account: AccountDto | null
  onClose: () => void
}

const DELETE_HINT_ID = 'account-delete-hint'

const REJECT_MESSAGE = {
  invalid: 'Saldo awal hanya boleh angka bulat, tanpa koma.',
  tooLarge: 'Nominal terlalu besar.',
} as const

// Dirender hanya saat terbuka (pemanggil memberi `key` per akun), sehingga
// state form selalu mulai dari nilai akun yang dipilih.
export function AccountFormSheet({ account, onClose }: AccountFormSheetProps) {
  const formId = useId()
  const online = useOnlineStatus()
  const createMutation = useCreateAccount()
  const updateMutation = useUpdateAccount()
  const deleteMutation = useDeleteAccount()
  const localReferences = useLocallyReferencedAccountIds()
  const [name, setName] = useState(account?.name ?? '')
  const [type, setType] = useState<AccountType>(account?.type ?? 'cash')
  const [openingBalance, setOpeningBalance] = useState<number | null>(
    account?.openingBalance ?? null,
  )
  // `null` = ikut tipe (hanya akun baru) sampai pengguna memilih ikon sendiri.
  const [iconChoice, setIconChoice] = useState<string | null>(
    account?.icon ?? null,
  )
  const [errors, setErrors] = useState<AccountFormErrors>({})
  const [confirmingArchive, setConfirmingArchive] = useState(false)
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  // 409 `accountHasTransactions`: akun tidak bisa dihapus, arsipkan saja.
  const [deleteBlocked, setDeleteBlocked] = useState(false)

  const icon = iconChoice ?? DEFAULT_ICON_BY_TYPE[type]
  const pending =
    createMutation.isPending ||
    updateMutation.isPending ||
    deleteMutation.isPending
  const isArchived = account?.archivedAt != null
  // Operasi lokal yang merujuk akun ini belum tentu sampai ke server; hapus
  // menunggu sampai semuanya tersinkron. Selama dibaca, anggap masih terkunci.
  const hasLocalOperations =
    account !== null &&
    (localReferences === undefined || localReferences.has(account.id))

  function clearError(field: AccountFormField) {
    setErrors((current) => {
      const next = { ...current }

      delete next[field]

      return next
    })
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    const result = validateAccountForm({ name, type, openingBalance, icon })

    if (!result.ok) {
      setErrors(result.errors)

      return
    }

    setErrors({})

    try {
      if (account) {
        const patch = diffAccount(account, result.input)

        if (Object.keys(patch).length > 0) {
          await updateMutation.mutateAsync({ id: account.id, patch })
        }
      } else {
        await createMutation.mutateAsync(result.input)
      }

      onClose()
    } catch (error) {
      setErrors(toAccountFormErrors(error))
    }
  }

  async function handleToggleArchive() {
    if (!account) return

    try {
      await updateMutation.mutateAsync({
        id: account.id,
        patch: { archived: !isArchived },
      })
      onClose()
    } catch (error) {
      setConfirmingArchive(false)
      setErrors(toAccountFormErrors(error))
    }
  }

  async function handleDelete() {
    if (!account) return

    try {
      await deleteMutation.mutateAsync(account.id)
      onClose()
    } catch (error) {
      setConfirmingDelete(false)

      if (
        error instanceof ApiError &&
        error.hasErrorCode('accountHasTransactions')
      ) {
        setDeleteBlocked(true)
        setErrors({})
      } else {
        setErrors(toAccountFormErrors(error))
      }
    }
  }

  return (
    <>
      <Sheet
        dismissible={!pending}
        open
        title={account ? 'Ubah akun' : 'Tambah akun'}
        onClose={onClose}
      >
        <form
          className="flex flex-col gap-4"
          id={formId}
          noValidate
          onSubmit={handleSubmit}
        >
          <TextField
            autoComplete="off"
            error={errors.name}
            label="Nama akun"
            maxLength={ACCOUNT_NAME_MAX_LENGTH}
            placeholder="mis. Dompet harian"
            value={name}
            onChange={(event) => {
              setName(event.target.value)
              clearError('name')
            }}
          />
          <SegmentedControl
            label="Tipe"
            options={ACCOUNT_TYPE_OPTIONS}
            value={type}
            onChange={setType}
          />
          <RupiahInput
            error={errors.openingBalance}
            hint={
              account
                ? 'Mengubah saldo awal menggeser saldo tanpa jejak. Untuk menyamakan dengan uang yang sebenarnya, pakai Koreksi saldo.'
                : 'Saldo saat akun mulai dicatat.'
            }
            label="Saldo awal"
            placeholder="0"
            value={openingBalance}
            onReject={(reason) =>
              setErrors((current) => ({
                ...current,
                openingBalance: REJECT_MESSAGE[reason],
              }))
            }
            onValueChange={(value) => {
              setOpeningBalance(value)
              clearError('openingBalance')
            }}
          />
          <IconPicker value={icon} onChange={setIconChoice} />

          {errors.form ? (
            <p className="text-sm text-danger" role="alert">
              {errors.form}
            </p>
          ) : null}
          {online ? null : (
            <p className={noticeClass} role="status">
              Butuh koneksi internet untuk menyimpan.
            </p>
          )}

          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <Button disabled={pending} variant="outline" onClick={onClose}>
              Batal
            </Button>
            <Button
              disabled={!online}
              loading={createMutation.isPending || updateMutation.isPending}
              loadingText="Menyimpan…"
              type="submit"
            >
              Simpan
            </Button>
          </div>
        </form>

        {account ? (
          <div className="flex flex-col gap-1 border-t border-line pt-4">
            <Button
              disabled={pending || !online}
              variant="ghost"
              onClick={() => setConfirmingArchive(true)}
            >
              {isArchived ? 'Buka arsip' : 'Arsipkan akun'}
            </Button>
            <p className="text-center text-xs text-ink-muted">
              {isArchived
                ? 'Akun diarsipkan: tidak dihitung di total saldo.'
                : 'Akun yang diarsipkan disembunyikan dari daftar. Tidak ada yang dihapus.'}
            </p>

            <button
              aria-describedby={DELETE_HINT_ID}
              className={cx(
                'inline-flex min-h-12 items-center justify-center rounded-full px-6 text-base font-medium text-danger transition-colors hover:bg-danger-soft disabled:cursor-not-allowed disabled:opacity-50',
                focusRing,
              )}
              disabled={pending || !online || hasLocalOperations}
              type="button"
              onClick={() => setConfirmingDelete(true)}
            >
              Hapus akun
            </button>
            <p
              className="text-center text-xs text-ink-muted"
              id={DELETE_HINT_ID}
            >
              {hasLocalOperations
                ? 'Masih ada transaksi di perangkat ini yang menunggu sinkron untuk akun ini. Tunggu sampai tersinkron, atau arsipkan saja.'
                : 'Hanya akun tanpa transaksi yang bisa dihapus. Sisanya cukup diarsipkan.'}
            </p>
            {deleteBlocked ? (
              <p className="text-center text-sm text-danger" role="alert">
                {isArchived
                  ? 'Akun punya transaksi, jadi tidak bisa dihapus. Akun ini sudah diarsipkan.'
                  : 'Akun punya transaksi, arsipkan saja.'}
              </p>
            ) : null}
          </div>
        ) : null}
      </Sheet>

      {account ? (
        <ConfirmDialog
          confirmLabel={isArchived ? 'Buka arsip' : 'Arsipkan'}
          description={
            isArchived
              ? 'Akun kembali muncul di daftar dan dihitung di total saldo.'
              : 'Akun disembunyikan dari daftar dan tidak dihitung di total saldo. Kamu bisa membukanya lagi lewat "Tampilkan diarsipkan".'
          }
          open={confirmingArchive}
          pending={updateMutation.isPending}
          title={
            isArchived
              ? `Buka arsip "${account.name}"?`
              : `Arsipkan "${account.name}"?`
          }
          onCancel={() => setConfirmingArchive(false)}
          onConfirm={handleToggleArchive}
        />
      ) : null}

      {account ? (
        <ConfirmDialog
          confirmLabel="Hapus"
          description="Akun dihapus permanen dan tidak bisa dikembalikan. Akun yang sudah punya transaksi tidak bisa dihapus."
          destructive
          open={confirmingDelete}
          pending={deleteMutation.isPending}
          title={`Hapus "${account.name}"?`}
          onCancel={() => setConfirmingDelete(false)}
          onConfirm={handleDelete}
        />
      ) : null}
    </>
  )
}
