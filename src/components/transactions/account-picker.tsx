import { ChoiceChip, ChoiceGroup } from '#/components/ui/choice-chip'
import { noticeClass } from '#/components/ui/cx'
import { AccountIcon } from '#/lib/accounts/icons'
import type { AccountDto } from '#/types/api/account'

import { selectableAccounts } from './transaction-values'

export interface AccountPickerProps {
  accounts: ReadonlyArray<AccountDto>
  /** `id` akun terpilih. Pemanggil mengisi akun terakhir dipakai sebagai awal. */
  value: string | null
  onChange: (accountId: string) => void
  label?: string
  error?: string
  disabled?: boolean
}

/** Pemilih akun berupa chip beserta ikonnya; satu ketukan untuk berganti. */
export function AccountPicker({
  accounts,
  value,
  onChange,
  label = 'Akun',
  error,
  disabled = false,
}: AccountPickerProps) {
  const options = selectableAccounts(accounts, value)

  if (options.length === 0) {
    return (
      <p className={noticeClass} role="status">
        Belum ada akun. Tambah akun dulu di menu Akun.
      </p>
    )
  }

  return (
    <ChoiceGroup error={error} label={label}>
      {(name) =>
        options.map((account) => (
          <ChoiceChip
            checked={account.id === value}
            disabled={disabled}
            key={account.id}
            name={name}
            value={account.id}
            onSelect={onChange}
          >
            <AccountIcon className="size-4" name={account.icon} />
            {account.name}
          </ChoiceChip>
        ))
      }
    </ChoiceGroup>
  )
}
