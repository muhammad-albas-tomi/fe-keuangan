import { BigNumber, Button, Sheet } from '#/components/ui'
import { ACCOUNT_TYPE_LABEL } from '#/lib/accounts/account-types'
import type { AccountDto } from '#/types/api/account'
import { formatRupiah } from '#/utils/rupiah'

const EDIT_HINT_ID = 'account-detail-edit-hint'

export interface AccountDetailSheetProps {
  account: AccountDto
  balance: number
  /** `false` bila offline atau daftar dari cache (A-11): hanya mengubah akun yang butuh server. */
  canEdit: boolean
  onAdjust: () => void
  onEdit: () => void
  onClose: () => void
}

/**
 * Pintu masuk aksi satu akun. Koreksi saldo berjalan offline (outbox), jadi
 * selalu aktif; mengubah, mengarsipkan, dan menghapus akun butuh server.
 */
export function AccountDetailSheet({
  account,
  balance,
  canEdit,
  onAdjust,
  onEdit,
  onClose,
}: AccountDetailSheetProps) {
  return (
    <Sheet open title={account.name} onClose={onClose}>
      <BigNumber
        caption={ACCOUNT_TYPE_LABEL[account.type]}
        label="Saldo"
        value={formatRupiah(balance)}
      />

      <div className="flex flex-col gap-3">
        <Button fullWidth onClick={onAdjust}>
          Koreksi saldo
        </Button>
        <p className="text-center text-xs text-ink-muted">
          Samakan saldo dengan uang yang sebenarnya ada. Selisihnya dicatat
          sebagai penyesuaian.
        </p>
        <Button
          aria-describedby={canEdit ? undefined : EDIT_HINT_ID}
          disabled={!canEdit}
          fullWidth
          variant="outline"
          onClick={onEdit}
        >
          Ubah akun
        </Button>
        {canEdit ? null : (
          <p className="text-center text-xs text-ink-muted" id={EDIT_HINT_ID}>
            Mengubah, mengarsipkan, atau menghapus akun butuh koneksi internet.
          </p>
        )}
      </div>
    </Sheet>
  )
}
