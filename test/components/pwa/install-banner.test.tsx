import '../../lib/db/structured-clone'
import 'fake-indexeddb/auto'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { deleteDB } from 'idb'

import { InstallBanner } from '#/components/pwa/install-banner'
import { localDateIn, resolveTimeZone } from '#/lib/daily-limit/today'
import { closeDb } from '#/lib/db/database'
import {
  DB_NAME,
  PWA_FIRST_VISIT_KEY,
  PWA_INSTALL_DISMISSED_KEY,
} from '#/lib/db/schema'
import { kvGet, kvSet } from '#/lib/db/stores'
import { promptInstall } from '#/lib/pwa/install-prompt'
import type { BeforeInstallPromptEvent } from '#/lib/pwa/install-prompt'

import { fireInstallPrompt } from '../../lib/pwa/fake-install'
import { resetDevice, setDevice } from '../../lib/pwa/fake-push'

const NOW = new Date('2026-12-23T05:00:00.000Z')
const EARLIER_VISIT = '2026-12-01'

// Hanya `Date` yang dipalsukan; timer tetap nyata untuk IndexedDB palsu.
function freezeDate() {
  jest.useFakeTimers({
    now: NOW,
    doNotFake: [
      'hrtime',
      'nextTick',
      'performance',
      'queueMicrotask',
      'requestAnimationFrame',
      'cancelAnimationFrame',
      'requestIdleCallback',
      'cancelIdleCallback',
      'setImmediate',
      'clearImmediate',
      'setInterval',
      'clearInterval',
      'setTimeout',
      'clearTimeout',
    ],
  })
}

async function renderBanner() {
  await act(async () => {
    render(<InstallBanner />)
  })
}

const bannerName = 'Pasang Batas Harian'

describe('InstallBanner', () => {
  beforeEach(freezeDate)

  afterEach(async () => {
    jest.useRealTimers()
    jest.restoreAllMocks()
    resetDevice()
    Reflect.deleteProperty(window, 'matchMedia')
    // Peristiwa pasang yang belum dipakai tidak boleh bocor ke tes lain.
    await promptInstall()
    await closeDb()
    await deleteDB(DB_NAME)
  })

  it('kunjungan pertama: tidak tampil dan tanggalnya dicatat', async () => {
    act(() => {
      fireInstallPrompt('accepted')
    })
    await renderBanner()

    await waitFor(async () =>
      expect(await kvGet(PWA_FIRST_VISIT_KEY)).toBe(
        localDateIn(resolveTimeZone(undefined), NOW),
      ),
    )
    expect(
      screen.queryByRole('region', { name: bannerName }),
    ).not.toBeInTheDocument()
  })

  it('kunjungan berulang di Chrome: Pasang membuka dialog peramban lalu spanduk hilang', async () => {
    await kvSet(PWA_FIRST_VISIT_KEY, EARLIER_VISIT)
    await renderBanner()
    await act(() => kvGet(PWA_FIRST_VISIT_KEY))

    // Tanpa beforeinstallprompt: peramban tidak bisa memasang, tidak tampil.
    expect(
      screen.queryByRole('region', { name: bannerName }),
    ).not.toBeInTheDocument()

    let event: BeforeInstallPromptEvent | undefined

    act(() => {
      event = fireInstallPrompt('accepted')
    })

    await userEvent.click(
      within(await screen.findByRole('region', { name: bannerName })).getByRole(
        'button',
        { name: 'Pasang' },
      ),
    )

    expect(event?.prompt).toHaveBeenCalledTimes(1)
    await waitFor(() =>
      expect(
        screen.queryByRole('region', { name: bannerName }),
      ).not.toBeInTheDocument(),
    )
  })

  it('Nanti saja: spanduk ditutup dan tidak ditawarkan lagi', async () => {
    await kvSet(PWA_FIRST_VISIT_KEY, EARLIER_VISIT)
    act(() => {
      fireInstallPrompt('accepted')
    })
    await renderBanner()

    await userEvent.click(
      await screen.findByRole('button', { name: 'Nanti saja' }),
    )

    expect(
      screen.queryByRole('region', { name: bannerName }),
    ).not.toBeInTheDocument()
    await waitFor(async () =>
      expect(await kvGet(PWA_INSTALL_DISMISSED_KEY)).toBe(true),
    )
  })

  it('iPhone di Safari: panduan singkat tanpa tombol Pasang', async () => {
    setDevice('iphone')
    await kvSet(PWA_FIRST_VISIT_KEY, EARLIER_VISIT)
    await renderBanner()

    const banner = await screen.findByRole('region', { name: bannerName })

    expect(banner).toHaveTextContent('ketuk tombol Bagikan')
    expect(banner).toHaveTextContent('Tambah ke Layar Utama')
    expect(
      screen.queryByRole('button', { name: 'Pasang' }),
    ).not.toBeInTheDocument()
  })

  it('sudah terpasang (mode aplikasi): tidak tampil', async () => {
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: (query: string) => ({
        matches: query === '(display-mode: standalone)',
      }),
    })
    await kvSet(PWA_FIRST_VISIT_KEY, EARLIER_VISIT)
    act(() => {
      fireInstallPrompt('accepted')
    })
    await renderBanner()

    // Memberi waktu pembacaan kv selesai.
    await act(() => kvGet(PWA_FIRST_VISIT_KEY))

    expect(
      screen.queryByRole('region', { name: bannerName }),
    ).not.toBeInTheDocument()
  })
})
