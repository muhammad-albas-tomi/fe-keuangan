import { useEffect, useMemo, useState } from 'react'

import { subscribeDataChanged } from '#/lib/db/changes'
import { SYNC_INITIAL_PULLED_KEY } from '#/lib/db/schema'
import { kvGet } from '#/lib/db/stores'
import { useTransactionsView } from '#/lib/transactions/queries'
import { accountBalances } from '#/lib/transactions/selectors'
import type { TransactionRow } from '#/lib/transactions/view'
import type { AccountDto } from '#/types/api/account'

/**
 * Saldo per akun yang ditampilkan (F04-4). Setelah pull awal selesai
 * (`initialPulled`), cermin lokal lengkap, jadi saldo dihitung dari
 * `accountBalances` dan ikut transaksi yang belum tersinkron. Sebelumnya
 * cermin belum lengkap, sehingga `balance` server yang dipakai.
 */
export function resolveBalances(
  accounts: ReadonlyArray<AccountDto>,
  rows: ReadonlyArray<TransactionRow> | undefined,
  initialPulled: boolean,
): Map<string, number> {
  if (!initialPulled || rows === undefined) {
    return new Map(accounts.map((account) => [account.id, account.balance]))
  }

  const local = accountBalances(accounts, rows)

  // `accountBalances` memuat semua akun masukan; `?? balance` hanya jaring pengaman.
  return new Map(
    accounts.map((account) => [
      account.id,
      local.get(account.id) ?? account.balance,
    ]),
  )
}

/** `true` setelah pull awal transaksi selesai di perangkat ini. `false` selama belum/tidak diketahui. */
export function useInitialPulled(): boolean {
  const [pulled, setPulled] = useState(false)

  useEffect(() => {
    let active = true
    let latest = 0

    function refresh() {
      const ticket = ++latest

      kvGet<boolean>(SYNC_INITIAL_PULLED_KEY)
        .then((value) => {
          if (active && ticket === latest) setPulled(value === true)
        })
        .catch(() => undefined)
    }

    refresh()

    const unsubscribe = subscribeDataChanged((store) => {
      if (store === 'kv') refresh()
    })

    return () => {
      active = false
      unsubscribe()
    }
  }, [])

  return pulled
}

/**
 * Saldo setiap akun: lokal (cermin + outbox) bila `initialPulled`, selain itu
 * `balance` server. Berubah seketika saat transaksi ditulis, tanpa jaringan.
 */
export function useAccountBalances(
  accounts: ReadonlyArray<AccountDto>,
): Map<string, number> {
  const initialPulled = useInitialPulled()
  const { data: rows } = useTransactionsView()

  return useMemo(
    () => resolveBalances(accounts, rows, initialPulled),
    [accounts, rows, initialPulled],
  )
}
