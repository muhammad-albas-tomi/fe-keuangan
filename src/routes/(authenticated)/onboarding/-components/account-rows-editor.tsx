import { Button, Select, TextField } from '#/components/ui'
import { cardClass, cx } from '#/components/ui/cx'
import { ACCOUNT_TYPE_OPTIONS } from '#/lib/accounts/account-types'
import { ACCOUNT_NAME_MAX_LENGTH } from '#/lib/accounts/form'
import type { AccountFormErrors } from '#/lib/accounts/form'
import {
  ACCOUNT_SUGGESTIONS,
  findSuggestionRow,
  newAccountRow,
  toggleAccountSuggestion,
} from '#/lib/onboarding/accounts'
import type { AccountRow } from '#/lib/onboarding/accounts'
import type { AccountType } from '#/types/api/account'
import { NominalField } from '#/components/budget'

export interface AccountRowsEditorProps {
  rows: ReadonlyArray<AccountRow>
  onChange: (rows: AccountRow[]) => void
  errors: Partial<Record<string, AccountFormErrors>>
  disabled?: boolean
}

/** Daftar akun dengan saldo awal dan saran "Tunai" / "Rekening bank" (F02-1 langkah 4). */
export function AccountRowsEditor({
  rows,
  onChange,
  errors,
  disabled = false,
}: AccountRowsEditorProps) {
  function patch(key: string, change: Partial<AccountRow>) {
    onChange(rows.map((row) => (row.key === key ? { ...row, ...change } : row)))
  }

  return (
    <div className="flex flex-col gap-6">
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium text-ink">
          Saran akun
        </legend>
        <div className="flex flex-wrap gap-2">
          {ACCOUNT_SUGGESTIONS.map((suggestion) => {
            const row = findSuggestionRow(rows, suggestion)

            return (
              <label
                className={cx(
                  'inline-flex min-h-11 cursor-pointer items-center rounded-full border border-line-strong px-4 text-sm font-medium text-ink transition-colors',
                  'has-checked:border-accent has-checked:bg-accent has-checked:text-accent-ink',
                  'has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand',
                  'has-disabled:cursor-not-allowed has-disabled:opacity-50',
                )}
                key={suggestion.name}
              >
                <input
                  checked={row !== undefined}
                  className="sr-only"
                  disabled={disabled || row?.source != null}
                  type="checkbox"
                  onChange={() =>
                    onChange(toggleAccountSuggestion(rows, suggestion))
                  }
                />
                {suggestion.name}
              </label>
            )
          })}
        </div>
      </fieldset>

      {rows.length === 0 ? (
        <p className="rounded-control bg-surface-muted px-4 py-3 text-sm text-ink-muted">
          Belum ada akun. Pilih saran di atas atau tambah sendiri. Bisa juga
          dilewati dan diisi nanti di menu Akun.
        </p>
      ) : (
        <ul aria-label="Daftar akun" className={cx(cardClass, 'px-5')}>
          {rows.map((row, index) => {
            const rowErrors = errors[row.key]

            return (
              <li
                className="flex flex-col gap-3 border-b border-line py-5 last:border-b-0"
                key={row.key}
              >
                <TextField
                  autoComplete="off"
                  disabled={disabled}
                  error={rowErrors?.name}
                  label={`Nama akun ${index + 1}`}
                  maxLength={ACCOUNT_NAME_MAX_LENGTH}
                  placeholder="Mis. Dompet harian"
                  value={row.name}
                  onChange={(event) =>
                    patch(row.key, { name: event.target.value })
                  }
                />
                <div className="grid grid-cols-2 items-start gap-3">
                  <Select
                    disabled={disabled}
                    label={`Tipe ${index + 1}`}
                    options={ACCOUNT_TYPE_OPTIONS}
                    value={row.type}
                    onChange={(event) =>
                      patch(row.key, {
                        type: event.target.value as AccountType,
                      })
                    }
                  />
                  <NominalField
                    disabled={disabled}
                    error={rowErrors?.openingBalance}
                    label={`Saldo awal ${index + 1}`}
                    placeholder="0"
                    value={row.openingBalance}
                    onValueChange={(openingBalance) =>
                      patch(row.key, { openingBalance })
                    }
                  />
                </div>
                {rowErrors?.form ? (
                  <p className="text-sm text-danger" role="alert">
                    {rowErrors.form}
                  </p>
                ) : null}
                {row.source === null ? (
                  <Button
                    aria-label={`Hapus akun ${index + 1}${row.name.trim() ? `: ${row.name.trim()}` : ''}`}
                    className="self-end"
                    disabled={disabled}
                    variant="ghost"
                    onClick={() =>
                      onChange(rows.filter(({ key }) => key !== row.key))
                    }
                  >
                    Hapus
                  </Button>
                ) : null}
              </li>
            )
          })}
        </ul>
      )}

      <Button
        disabled={disabled}
        variant="outline"
        onClick={() => onChange([...rows, newAccountRow()])}
      >
        Tambah akun lain
      </Button>
    </div>
  )
}
