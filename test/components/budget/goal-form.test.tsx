import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'

import { GoalForm } from '#/components/budget/goal-form'
import { EMPTY_GOAL_VALUES } from '#/components/budget/goal-preview'
import type {
  GoalContext,
  GoalFormErrors,
  GoalFormValues,
} from '#/components/budget/goal-preview'

const CONTEXT: GoalContext = {
  income: 5_000_000,
  fixedTotal: 3_500_000,
  today: '2026-01-10',
  periodStartDay: 1,
}

function Harness({
  initial = EMPTY_GOAL_VALUES,
  context = CONTEXT,
  errors,
  lockType,
}: {
  initial?: GoalFormValues
  context?: GoalContext
  errors?: GoalFormErrors
  lockType?: boolean
}) {
  const [values, setValues] = useState(initial)

  return (
    <GoalForm
      context={context}
      errors={errors}
      lockType={lockType}
      values={values}
      onChange={setValues}
    />
  )
}

describe('GoalForm', () => {
  it('tabungan: pratinjau kebutuhan per bulan muncul setelah target dan tenggat terisi', async () => {
    const user = userEvent.setup()

    render(<Harness context={{ ...CONTEXT, income: 20_000_000 }} />)

    expect(
      screen.getByText(/isi jumlah target dan tenggat/i),
    ).toBeInTheDocument()

    await user.type(screen.getByLabelText('Jumlah target'), '10000000')
    await user.type(screen.getByLabelText('Tenggat'), '2026-06-30')

    expect(screen.getByText(/1\.666\.667/)).toBeInTheDocument()
    expect(screen.getByText('/ bulan')).toBeInTheDocument()
    expect(screen.getByText(/selama 6 periode/i)).toBeInTheDocument()
    expect(screen.queryByText(/maksimal/i)).not.toBeInTheDocument()
  })

  it('menolak target tak realistis dengan jumlah maksimum (BR-5)', () => {
    render(
      <Harness
        initial={{
          type: 'savings',
          name: 'Liburan',
          targetAmount: 10_000_000,
          savedAmount: null,
          deadline: '2026-06-30',
        }}
      />,
    )

    expect(
      screen.getByText(/Maksimal Rp\s1\.500\.000 per bulan/),
    ).toBeInTheDocument()
  })

  it('tanpa pemasukan, pratinjau meminta pemasukan dan tidak menolak', () => {
    render(
      <Harness
        context={{ ...CONTEXT, income: null }}
        initial={{
          type: 'savings',
          name: 'Liburan',
          targetAmount: 10_000_000,
          savedAmount: null,
          deadline: '2026-06-30',
        }}
      />,
    )

    expect(screen.getByText(/isi pemasukan dulu/i)).toBeInTheDocument()
    expect(screen.queryByText(/maksimal/i)).not.toBeInTheDocument()
  })

  it('tenggat tidak bisa dipilih sebelum hari ini', () => {
    render(<Harness />)

    expect(screen.getByLabelText('Tenggat')).toHaveAttribute('type', 'date')
    expect(screen.getByLabelText('Tenggat')).toHaveAttribute(
      'min',
      '2026-01-10',
    )
  })

  it('batas belanja menyembunyikan terkumpul dan tenggat serta menampilkan dampak pada F', async () => {
    const user = userEvent.setup()

    render(<Harness />)

    await user.click(screen.getByLabelText('Batas belanja'))

    expect(screen.queryByLabelText('Tenggat')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Sudah terkumpul')).not.toBeInTheDocument()

    await user.type(screen.getByLabelText('Batas belanja per bulan'), '1000000')

    expect(screen.getByText('Dana fleksibel jadi')).toBeInTheDocument()
    expect(screen.getByText(/Rp\s1\.000\.000/)).toBeInTheDocument()
  })

  it('batas belanja tanpa pemasukan tidak menghitung F', () => {
    render(
      <Harness
        context={{ ...CONTEXT, income: null }}
        initial={{
          ...EMPTY_GOAL_VALUES,
          type: 'spending_cap',
          targetAmount: 800_000,
        }}
      />,
    )

    expect(screen.getByText(/isi pemasukan untuk melihat/i)).toBeInTheDocument()
  })

  it('mengunci jenis target saat mengubah target yang ada', () => {
    render(<Harness lockType />)

    expect(screen.getByLabelText('Tabungan')).toBeDisabled()
    expect(screen.getByLabelText('Batas belanja')).toBeDisabled()
  })

  it('menampilkan error server per attr', () => {
    render(
      <Harness
        errors={{
          name: 'Nama salah',
          targetAmount: 'Target salah',
          savedAmount: 'Terkumpul salah',
          deadline: 'Tenggat salah',
          form: 'Target aktif sudah 3.',
        }}
      />,
    )

    expect(screen.getByLabelText('Nama target')).toHaveAccessibleDescription(
      'Nama salah',
    )
    expect(screen.getByLabelText('Jumlah target')).toBeInvalid()
    expect(screen.getByLabelText('Sudah terkumpul')).toBeInvalid()
    expect(screen.getByLabelText('Tenggat')).toBeInvalid()
    expect(screen.getByText('Target aktif sudah 3.')).toBeInTheDocument()
  })

  it('terkumpul yang melebihi target menyatakan sudah cukup', () => {
    render(
      <Harness
        initial={{
          type: 'savings',
          name: 'Dana',
          targetAmount: 1_000_000,
          savedAmount: 2_000_000,
          deadline: '2026-06-30',
        }}
      />,
    )

    expect(screen.getByText(/sudah mencukupi target/i)).toBeInTheDocument()
  })
})
