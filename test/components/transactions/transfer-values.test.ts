import { validateTransferForm } from '#/components/transactions/transfer-values'
import type { TransferFormValues } from '#/components/transactions/transfer-values'

const TODAY = '2026-12-21'

function values(
  overrides: Partial<TransferFormValues> = {},
): TransferFormValues {
  return {
    amount: 150_000,
    fromAccountId: 'dompet',
    toAccountId: 'bca',
    occurredOn: TODAY,
    note: '',
    ...overrides,
  }
}

describe('validateTransferForm', () => {
  it('membentuk draf transfer: dua akun, tanpa kategori, source manual, note kosong → null', () => {
    expect(
      validateTransferForm(values({ note: '   ' }), { today: TODAY }),
    ).toEqual({
      ok: true,
      draft: {
        type: 'transfer',
        source: 'manual',
        accountId: 'dompet',
        toAccountId: 'bca',
        categoryId: null,
        amount: 150_000,
        occurredOn: TODAY,
        note: null,
      },
    })
  })

  it('catatan di-trim', () => {
    const result = validateTransferForm(values({ note: '  bayar kos ' }), {
      today: TODAY,
    })

    expect(result).toMatchObject({ ok: true, draft: { note: 'bayar kos' } })
  })

  it('akun asal sama dengan tujuan ditolak (transferInvalid sisi klien)', () => {
    expect(
      validateTransferForm(values({ toAccountId: 'dompet' }), { today: TODAY }),
    ).toEqual({
      ok: false,
      errors: { toAccountId: 'Akun asal dan tujuan harus berbeda.' },
    })
  })

  it('nominal kosong atau nol dan akun belum dipilih ditolak semuanya sekaligus', () => {
    expect(
      validateTransferForm(
        values({ amount: 0, fromAccountId: null, toAccountId: null }),
        { today: TODAY },
      ),
    ).toEqual({
      ok: false,
      errors: {
        amount: 'Isi nominalnya dulu.',
        fromAccountId: 'Pilih akun asal.',
        toAccountId: 'Pilih akun tujuan.',
      },
    })
  })

  it('tanggal: besok boleh, lusa ditolak, format salah ditolak', () => {
    expect(
      validateTransferForm(values({ occurredOn: '2026-12-22' }), {
        today: TODAY,
      }).ok,
    ).toBe(true)
    expect(
      validateTransferForm(values({ occurredOn: '2026-12-23' }), {
        today: TODAY,
      }),
    ).toMatchObject({
      ok: false,
      errors: { occurredOn: 'Tanggal tidak boleh lebih dari besok.' },
    })
    expect(
      validateTransferForm(values({ occurredOn: '' }), { today: TODAY }),
    ).toMatchObject({
      ok: false,
      errors: { occurredOn: 'Isi tanggal yang valid.' },
    })
  })
})
