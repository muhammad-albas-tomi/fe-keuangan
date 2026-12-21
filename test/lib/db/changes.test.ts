import type * as ChangesModule from '#/lib/db/changes'

type Listener = (event: { data: unknown }) => void

const channels = new Set<FakeBroadcastChannel>()

class FakeBroadcastChannel {
  private listeners: Listener[] = []

  constructor(readonly name: string) {
    channels.add(this)
  }

  addEventListener(_type: 'message', listener: Listener) {
    this.listeners.push(listener)
  }

  postMessage(data: unknown) {
    for (const channel of channels) {
      if (channel !== this && channel.name === this.name) channel.receive(data)
    }
  }

  receive(data: unknown) {
    this.listeners.forEach((listener) => listener({ data }))
  }
}

// Satu "tab" = satu instans modul terisolasi (daftar pendengar dan kanal sendiri).
function openTab(): typeof ChangesModule {
  let tab!: typeof ChangesModule

  jest.isolateModules(() => {
    tab = require('#/lib/db/changes') as typeof ChangesModule
  })

  return tab
}

const globals = globalThis as { BroadcastChannel?: unknown }
const originalChannel = globals.BroadcastChannel

beforeEach(() => {
  globals.BroadcastChannel = FakeBroadcastChannel
})

afterEach(() => {
  channels.clear()
  globals.BroadcastChannel = originalChannel
})

describe('lib/db/changes', () => {
  it('memberi tahu pendengar di tab yang sama, sinkron, per store', () => {
    const tab = openTab()
    const listener = jest.fn()

    tab.subscribeDataChanged(listener)
    tab.notifyDataChanged('transactions')
    tab.notifyDataChanged('outbox')

    expect(listener.mock.calls).toEqual([['transactions'], ['outbox']])
  })

  it('berhenti memberi tahu setelah berhenti berlangganan', () => {
    const tab = openTab()
    const stays = jest.fn()
    const leaves = jest.fn()

    tab.subscribeDataChanged(stays)
    const unsubscribe = tab.subscribeDataChanged(leaves)
    unsubscribe()
    tab.notifyDataChanged('goals')

    expect(stays).toHaveBeenCalledWith('goals')
    expect(leaves).not.toHaveBeenCalled()
  })

  it('pendengar yang berhenti saat dipanggil tidak mengganggu pendengar lain', () => {
    const tab = openTab()
    const second = jest.fn()
    const unsubscribeFirst = tab.subscribeDataChanged(() => unsubscribeFirst())

    tab.subscribeDataChanged(second)
    tab.notifyDataChanged('kv')

    expect(second).toHaveBeenCalledTimes(1)
  })

  it('perubahan di satu tab sampai ke tab lain lewat BroadcastChannel dan tidak berulang', () => {
    const writer = openTab()
    const reader = openTab()
    const writerListener = jest.fn()
    const readerListener = jest.fn()

    writer.subscribeDataChanged(writerListener)
    reader.subscribeDataChanged(readerListener)
    writer.notifyDataChanged('accounts')

    expect(readerListener.mock.calls).toEqual([['accounts']])
    expect(writerListener.mock.calls).toEqual([['accounts']])
  })

  it('pengirim tanpa pendengar tetap meneruskan ke tab lain', () => {
    const writer = openTab()
    const reader = openTab()
    const readerListener = jest.fn()

    reader.subscribeDataChanged(readerListener)
    writer.notifyDataChanged('categories')

    expect(readerListener).toHaveBeenCalledWith('categories')
  })

  it('mengabaikan pesan kanal yang bukan nama store', () => {
    const tab = openTab()
    const listener = jest.fn()

    tab.subscribeDataChanged(listener)

    const [channel] = [...channels]

    channel.receive('toString')
    channel.receive({ store: 'kv' })
    channel.receive(null)
    channel.receive('goals')

    expect(listener.mock.calls).toEqual([['goals']])
  })

  it('tetap bekerja di tab sendiri tanpa BroadcastChannel', () => {
    globals.BroadcastChannel = undefined
    const tab = openTab()
    const listener = jest.fn()

    tab.subscribeDataChanged(listener)
    tab.notifyDataChanged('transactions')

    expect(listener).toHaveBeenCalledWith('transactions')
    expect(channels.size).toBe(0)
  })
})
