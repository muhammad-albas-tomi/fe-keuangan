import { useState } from 'react'
import type { RegisterSWOptions } from 'vite-plugin-pwa/types'

// Pengganti `virtual:pwa-register/react` (lihat moduleNameMapper di
// jest.config.js). Tes mengatur status awal lewat `pwaRegisterMock`.
export const pwaRegisterMock = {
  needRefresh: false,
  offlineReady: false,
  options: undefined as RegisterSWOptions | undefined,
  updateServiceWorker: jest.fn((_reloadPage?: boolean) => Promise.resolve()),
  reset() {
    this.needRefresh = false
    this.offlineReady = false
    this.options = undefined
    this.updateServiceWorker.mockClear()
  },
}

export function useRegisterSW(options?: RegisterSWOptions) {
  pwaRegisterMock.options = options

  return {
    needRefresh: useState(pwaRegisterMock.needRefresh),
    offlineReady: useState(pwaRegisterMock.offlineReady),
    updateServiceWorker: pwaRegisterMock.updateServiceWorker,
  }
}
