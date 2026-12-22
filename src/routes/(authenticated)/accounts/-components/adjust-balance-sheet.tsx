import { useRef, useState } from 'react'
import type { FormEvent } from 'react'

import { AmountDisplay, Button, RupiahKeypad, Sheet } from '#/components/ui'
import { noticeClass } from '#/components/ui/cx'
import { planAdjustment, recordAdjustment } from '#/lib/accounts/adjustment'
import { localDateIn, resolveTimeZone } from '#/lib/daily-limit/today'
import { useAuth } from '#/lib/auth/context'
import type { AccountDto } from '#/types/api/account'
import { formatRupiah } from '#/utils/rupiah'

export interface AdjustBalanceSheetProps {
  account: AccountDto
  /** Saldo yang tercatat di aplikasi saat ini (lokal bila sudah ditarik). */
  recordedBalance: number
  onClose: () => void
  /** Koreksi tersimpan di perangkat; pesan ringkas untuk layar daftar. */
  onRecorded: (message: string) => void
}

const SAME_BALANCE_MESSAGE =
  'Saldo sudah sama dengan yang tercatat, tidak ada yang perlu dikoreksi.'

/**
 * Koreksi saldo (F04-4, D-10): pengguna mengetik saldo nyata, selisihnya
 * dicatat sebagai transaksi `adjustment` lewat outbox. Bekerja offline.
 */
export function AdjustBalanceSheet({
  account,
  recordedBalance,
  onClose,
  onRecorded,
}: AdjustBalanceSheetProps) {
  const timeZone = useAuth((store) => resolveTimeZone(store.user?.timezone))
  const [value, setValue] = useState<number | null>(null)
  // Papan angka menyatakan 0 sebagai `null`; `touched` membedakan "saldo 0"
  // dari "belum diisi".
  const [touched, setTouched] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const submittingRef = useRef(false)

  const actual = touched ? (value ?? 0) : null
  const plan = actual === null ? null : planAdjustment(recordedBalance, actual)

  function change(next: number | null) {
    setValue(next)
    setTouched(true)
    setError(null)
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (submittingRef.current) return

    if (actual === null) {
      setError('Isi saldo sebenarnya dulu. Ketuk 0 bila akunnya kosong.')

      return
    }

    if (plan === null) {
      setError(SAME_BALANCE_MESSAGE)

      return
    }

    submittingRef.current = true
    setPending(true)

    try {
      await recordAdjustment({
        accountId: account.id,
        recordedBalance,
        actualBalance: actual,
        occurredOn: localDateIn(timeZone, new Date()),
      })
      onRecorded(
        `Saldo ${account.name} dikoreksi menjadi ${formatRupiah(actual)}.`,
      )
    } catch {
      setError('Koreksi belum bisa disimpan di perangkat. Coba lagi.')
      submittingRef.current = false
      setPending(false)
    }
  }

  return (
    <Sheet
      description={`Saldo tercatat di aplikasi: ${formatRupiah(recordedBalance)}. Ketik saldo yang sebenarnya ada di akun ini.`}
      dismissible={!pending}
      open
      title={`Koreksi saldo ${account.name}`}
      onClose={onClose}
    >
      <form
        className="flex flex-col gap-3"
        noValidate
        onSubmit={(event) => void handleSubmit(event)}
      >
        <AmountDisplay label="Saldo sebenarnya" value={value} />

        {plan ? (
          <p className="text-center text-sm text-ink-muted" role="status">
            Selisih {plan.type === 'income' ? '+' : '-'}
            {formatRupiah(plan.amount)} dicatat sebagai penyesuaian{' '}
            {plan.type === 'income' ? 'pemasukan' : 'pengeluaran'}. Tidak
            dihitung sebagai belanja harian.
          </p>
        ) : null}

        <RupiahKeypad
          disabled={pending}
          label="Papan angka saldo sebenarnya"
          value={value}
          onValueChange={change}
        />

        {error ? (
          <p className="text-sm text-danger" role="alert">
            {error}
          </p>
        ) : null}
        {navigator.onLine ? null : (
          <p className={noticeClass} role="status">
            Kamu sedang offline. Koreksi disimpan di perangkat dan dikirim saat
            tersambung.
          </p>
        )}

        <Button
          fullWidth
          loading={pending}
          loadingText="Menyimpan..."
          type="submit"
        >
          Simpan koreksi
        </Button>
      </form>
    </Sheet>
  )
}
