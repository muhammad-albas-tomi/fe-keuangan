import { render, screen } from '@testing-library/react'

import { BudgetSummaryCard } from '#/components/budget/budget-summary-card'
import type { BudgetSummaryCardProps } from '#/components/budget/budget-summary-card'

const BASE: BudgetSummaryCardProps = {
  income: 5_000_000,
  fixedTotal: 1_000_000,
  savingsTarget: 500_000,
  flexibleFund: 3_500_000,
  dailyLimit: 116_666,
}

describe('BudgetSummaryCard', () => {
  it('menampilkan B_h dan F besar beserta rincian P − T − S', () => {
    render(<BudgetSummaryCard {...BASE} />)

    expect(screen.getByTestId('daily-limit-value')).toHaveTextContent(
      /Rp\s116\.666/,
    )
    expect(screen.getByTestId('flexible-fund-value')).toHaveTextContent(
      /Rp\s3\.500\.000/,
    )
    expect(screen.getByText('Pemasukan').nextSibling).toHaveTextContent(
      /Rp\s5\.000\.000/,
    )
    expect(screen.getByText('Tagihan tetap').nextSibling).toHaveTextContent(
      /−Rp\s1\.000\.000/,
    )
    expect(screen.getByText('Tabungan').nextSibling).toHaveTextContent(
      /−Rp\s500\.000/,
    )
    expect(screen.queryByText('Perkiraan')).not.toBeInTheDocument()
  })

  it.each([
    ['green', 'Aman', 'text-brand'],
    ['yellow', 'Waspada', 'text-warn-ink'],
    ['red', 'Melewati batas', 'text-danger'],
  ] as const)(
    'status %s memberi label dan warna D-02',
    (status, label, cls) => {
      render(<BudgetSummaryCard {...BASE} status={status} />)

      expect(screen.getByText(label)).toBeInTheDocument()
      expect(screen.getByTestId('daily-limit-value')).toHaveClass(cls)
    },
  )

  it('tanpa status angka berwarna netral', () => {
    render(<BudgetSummaryCard {...BASE} />)

    expect(screen.getByTestId('daily-limit-value')).toHaveClass('text-ink')
  })

  it('menandai perkiraan untuk periode yang belum dibuat', () => {
    render(<BudgetSummaryCard {...BASE} projected />)

    expect(screen.getByText('Perkiraan')).toBeInTheDocument()
  })

  it('dana habis: F merah dan ada penjelasan', () => {
    render(
      <BudgetSummaryCard {...BASE} dailyLimit={0} flexibleFund={-200_000} />,
    )

    expect(screen.getByTestId('flexible-fund-value')).toHaveClass('text-danger')
    expect(screen.getByTestId('flexible-fund-value')).toHaveTextContent(
      /-Rp\s200\.000/,
    )
    expect(screen.getByText(/dana fleksibel habis/i)).toBeInTheDocument()
  })

  it('B_h belum bisa dihitung ditampilkan sebagai strip', () => {
    render(<BudgetSummaryCard {...BASE} dailyLimit={null} />)

    expect(screen.getByTestId('daily-limit-value')).toHaveTextContent('–')
  })

  it('tanpa pemasukan mengajak mengisi dan tidak menampilkan angka', () => {
    render(
      <BudgetSummaryCard
        {...BASE}
        dailyLimit={null}
        flexibleFund={null}
        income={null}
      />,
    )

    expect(screen.getByText(/isi pemasukan bulanan/i)).toBeInTheDocument()
    expect(screen.queryByTestId('daily-limit-value')).not.toBeInTheDocument()
  })

  it('status memuat bersifat busy', () => {
    render(<BudgetSummaryCard {...BASE} loading />)

    expect(screen.getByRole('status')).toHaveAttribute('aria-busy', 'true')
    expect(screen.queryByTestId('daily-limit-value')).not.toBeInTheDocument()
  })
})
