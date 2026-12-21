import type { AccountType } from '#/types/api/account'

export const ACCOUNT_TYPE_LABEL: Record<AccountType, string> = {
  cash: 'Tunai',
  bank: 'Bank',
  ewallet: 'E-wallet',
}

export const ACCOUNT_TYPE_OPTIONS: ReadonlyArray<{
  value: AccountType
  label: string
}> = [
  { value: 'cash', label: ACCOUNT_TYPE_LABEL.cash },
  { value: 'bank', label: ACCOUNT_TYPE_LABEL.bank },
  { value: 'ewallet', label: ACCOUNT_TYPE_LABEL.ewallet },
]
