import type { BeforeInstallPromptEvent } from '#/lib/pwa/install-prompt'

/** Peramban Chromium menawarkan pemasangan (`beforeinstallprompt`). */
export function fireInstallPrompt(outcome: 'accepted' | 'dismissed') {
  const event = new Event('beforeinstallprompt', {
    cancelable: true,
  }) as BeforeInstallPromptEvent

  Object.assign(event, {
    prompt: jest.fn(() => Promise.resolve()),
    userChoice: Promise.resolve({ outcome, platform: 'web' }),
  })
  window.dispatchEvent(event)

  return event
}
