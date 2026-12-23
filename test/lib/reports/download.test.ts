import { REVOKE_DELAY_MS, triggerDownload } from '#/lib/reports/download'

describe('triggerDownload', () => {
  const original = {
    create: URL.createObjectURL,
    revoke: URL.revokeObjectURL,
  }

  afterEach(() => {
    URL.createObjectURL = original.create
    URL.revokeObjectURL = original.revoke
    jest.restoreAllMocks()
    jest.useRealTimers()
  })

  it('object URL ke <a download> yang diklik lalu dilepas; URL dicabut sesudahnya', () => {
    jest.useFakeTimers()

    const blob = new Blob(['a'])
    const create = jest.fn((_blob: Blob) => 'blob:unduhan-1')
    const revoke = jest.fn()
    const clicked: Array<{
      href: string
      download: string
      attached: boolean
      link: HTMLAnchorElement
    }> = []

    URL.createObjectURL = create
    URL.revokeObjectURL = revoke
    jest
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(function (this: HTMLAnchorElement) {
        clicked.push({
          href: this.href,
          download: this.download,
          attached: this.isConnected,
          link: this,
        })
      })

    triggerDownload(blob, 'transaksi-2026-12-01-2026-12-23.csv')

    expect(create).toHaveBeenCalledWith(blob)
    expect(clicked).toHaveLength(1)
    expect(clicked[0]).toMatchObject({
      href: 'blob:unduhan-1',
      download: 'transaksi-2026-12-01-2026-12-23.csv',
      attached: true,
    })
    expect(clicked[0].link.isConnected).toBe(false)

    // Dicabut setelah peramban sempat membaca blob, bukan seketika.
    expect(revoke).not.toHaveBeenCalled()
    jest.advanceTimersByTime(REVOKE_DELAY_MS)
    expect(revoke).toHaveBeenCalledWith('blob:unduhan-1')
  })
})
