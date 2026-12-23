import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'

import { NETWORK_ERROR_MESSAGE } from '#/lib/auth'
import { api } from '#/lib/axios'
import { getAdviceErrorMessage } from '#/lib/advice/errors'
import { useAdvice, useAdviceFeedback } from '#/lib/advice/queries'
import type { AdviceDto } from '#/types/api/advice'

import { item, requests, serve } from '../budgets/fixtures'

function makeAdvice(overrides: Partial<AdviceDto> = {}): AdviceDto {
  return {
    id: 'adv-1',
    ruleCode: 'R01',
    message: 'Belanja makan sudah Rp 600.000, di atas rata-rata.',
    amount: 600_000,
    shownOn: '2026-12-23',
    feedback: null,
    ...overrides,
  }
}

function setup() {
  const client = new QueryClient()
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  )

  return { client, wrapper }
}

const ADVICE = [makeAdvice(), makeAdvice({ id: 'adv-2', ruleCode: 'R03' })]

describe('lib/advice/queries', () => {
  afterEach(() => {
    jest.restoreAllMocks()
  })

  async function loaded() {
    const { wrapper } = setup()
    const updated = makeAdvice({ feedback: 'not_helpful' })

    serve({
      'GET /advice': (config) => item(config, ADVICE),
      'POST /advice/adv-1/feedback': (config) => item(config, updated),
    })

    const view = renderHook(
      () => ({ advice: useAdvice(), feedback: useAdviceFeedback() }),
      { wrapper },
    )

    await waitFor(() => expect(view.result.current.advice.data).toEqual(ADVICE))

    return { view, updated }
  }

  it('useAdvice: GET /advice', async () => {
    await loaded()

    expect(decodeURIComponent(api.getUri(requests[0]))).toMatch(/\/advice$/)
    expect(requests[0].method).toBe('get')
  })

  it('feedback: POST body {feedback}; butir hasil menggantikan butir itu di cache tanpa ambil ulang', async () => {
    const { view, updated } = await loaded()

    await act(async () => {
      await view.result.current.feedback.mutateAsync({
        id: 'adv-1',
        feedback: 'not_helpful',
      })
    })

    const post = requests[1]

    expect(post.method).toBe('post')
    expect(post.url).toBe('/advice/adv-1/feedback')
    expect(JSON.parse(post.data as string)).toEqual({
      feedback: 'not_helpful',
    })
    await waitFor(() =>
      expect(view.result.current.advice.data).toEqual([updated, ADVICE[1]]),
    )
    expect(requests.filter((r) => r.method === 'get')).toHaveLength(1)
  })

  it('offline: feedback ditolak tanpa request, pesan koneksi; cache tetap', async () => {
    const { view } = await loaded()

    jest.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    serve({})

    let error: unknown

    await act(async () => {
      error = await view.result.current.feedback
        .mutateAsync({ id: 'adv-1', feedback: 'helpful' })
        .catch((reason: unknown) => reason)
    })

    expect(requests).toHaveLength(0)
    expect(getAdviceErrorMessage(error)).toBe(NETWORK_ERROR_MESSAGE)
    expect(view.result.current.advice.data).toEqual(ADVICE)
  })
})
