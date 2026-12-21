import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'

import { ChoiceChip, ChoiceGroup } from '#/components/ui'

function Harness({ error }: { error?: string }) {
  const [value, setValue] = useState('a')

  return (
    <ChoiceGroup error={error} label="Pilihan">
      {(name) =>
        ['a', 'b', 'c'].map((item) => (
          <ChoiceChip
            checked={value === item}
            key={item}
            name={name}
            value={item}
            onSelect={setValue}
          >
            Chip {item}
          </ChoiceChip>
        ))
      }
    </ChoiceGroup>
  )
}

describe('ChoiceGroup / ChoiceChip', () => {
  it('radiogroup berlabel; panah memindahkan pilihan', async () => {
    const user = userEvent.setup()

    render(<Harness />)

    expect(screen.getByRole('radiogroup', { name: 'Pilihan' })).toBeVisible()

    await user.tab()
    expect(screen.getByRole('radio', { name: 'Chip a' })).toHaveFocus()

    await user.keyboard('{ArrowRight}')
    expect(screen.getByRole('radio', { name: 'Chip b' })).toBeChecked()
  })

  it('error menandai grup tidak valid dan dibacakan', () => {
    render(<Harness error="Pilih salah satu." />)

    const group = screen.getByRole('radiogroup', { name: 'Pilihan' })

    expect(group).toBeInvalid()
    expect(group).toHaveAccessibleDescription('Pilih salah satu.')
    expect(screen.getByRole('alert')).toHaveTextContent('Pilih salah satu.')
  })
})
