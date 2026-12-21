import { render, screen } from '@testing-library/react'

import { SyncStateBadge } from '#/components/sync/sync-state-badge'

describe('SyncStateBadge', () => {
  it('baris yang sudah tersinkron tidak diberi lencana', () => {
    const { container } = render(<SyncStateBadge state="synced" />)

    expect(container).toBeEmptyDOMElement()
  })

  it.each([
    ['pending', 'Belum tersinkron', 'bg-surface-muted'],
    ['conflict', 'Bentrok', 'bg-warn-soft'],
    ['rejected', 'Ditolak', 'bg-danger-soft'],
  ] as const)('%s → "%s"', (state, label, tone) => {
    render(<SyncStateBadge state={state} />)

    expect(screen.getByText(label)).toHaveClass(tone)
    expect(screen.getByText(label)).toHaveAttribute('data-sync-state', state)
  })
})
