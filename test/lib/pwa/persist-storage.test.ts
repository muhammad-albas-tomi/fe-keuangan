import type { PersistResult } from '#/lib/pwa/persist-storage'

type StorageStub = {
  persisted: jest.Mock<Promise<boolean>>
  persist?: jest.Mock<Promise<boolean>>
}

function stubStorage(storage: StorageStub | undefined) {
  Object.defineProperty(navigator, 'storage', {
    configurable: true,
    value: storage,
  })
}

// Modul menyimpan hasil per muat halaman, jadi tiap tes memuat ulang modul.
async function loadRequest(): Promise<() => Promise<PersistResult>> {
  jest.resetModules()
  const mod = await import('#/lib/pwa/persist-storage')

  return mod.requestPersistentStorage
}

describe('requestPersistentStorage', () => {
  afterEach(() => stubStorage(undefined))

  it('melaporkan unsupported bila Storage API tidak ada', async () => {
    stubStorage(undefined)
    const request = await loadRequest()

    await expect(request()).resolves.toBe('unsupported')
  })

  it('melaporkan unsupported bila persist() tidak tersedia', async () => {
    stubStorage({ persisted: jest.fn() })
    const request = await loadRequest()

    await expect(request()).resolves.toBe('unsupported')
  })

  it('tidak meminta lagi bila penyimpanan sudah persisten', async () => {
    const storage = {
      persisted: jest.fn().mockResolvedValue(true),
      persist: jest.fn(),
    }
    stubStorage(storage)
    const request = await loadRequest()

    await expect(request()).resolves.toBe('persisted')
    expect(storage.persist).not.toHaveBeenCalled()
  })

  it.each([
    [true, 'persisted'],
    [false, 'denied'],
  ] as const)('persist() = %s → %s', async (granted, expected) => {
    stubStorage({
      persisted: jest.fn().mockResolvedValue(false),
      persist: jest.fn().mockResolvedValue(granted),
    })
    const request = await loadRequest()

    await expect(request()).resolves.toBe(expected)
  })

  it('kegagalan persist() menjadi denied dan boleh dicoba lagi', async () => {
    const storage = {
      persisted: jest.fn().mockResolvedValue(false),
      persist: jest
        .fn()
        .mockRejectedValueOnce(new Error('gagal'))
        .mockResolvedValueOnce(true),
    }
    stubStorage(storage)
    const request = await loadRequest()

    await expect(request()).resolves.toBe('denied')
    await expect(request()).resolves.toBe('persisted')
    expect(storage.persist).toHaveBeenCalledTimes(2)
  })

  it('kegagalan persisted() menjadi denied', async () => {
    stubStorage({
      persisted: jest.fn().mockRejectedValue(new Error('gagal')),
      persist: jest.fn(),
    })
    const request = await loadRequest()

    await expect(request()).resolves.toBe('denied')
  })

  it('hanya meminta sekali per muat halaman', async () => {
    const storage = {
      persisted: jest.fn().mockResolvedValue(false),
      persist: jest.fn().mockResolvedValue(true),
    }
    stubStorage(storage)
    const request = await loadRequest()

    await Promise.all([request(), request()])
    await request()

    expect(storage.persist).toHaveBeenCalledTimes(1)
  })
})
